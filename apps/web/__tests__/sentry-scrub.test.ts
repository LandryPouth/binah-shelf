import { ERROR_SCRUB_CASES as CASES, scrubErrorBreadcrumb, scrubErrorEvent } from "@binah/shared";
import * as Sentry from "@sentry/nextjs";
import { describe, expect, it, vi } from "vitest";
import { SCRUB_STATIC_SPAN, SENTRY_DATA_COLLECTION, sentryOptions } from "@/lib/sentry-options";
import { sampleRate, tracesSampler } from "@/lib/sentry-tracing";

describe("the web's error scrubber (the cases the API's scrubber runs too)", () => {
  it("removes the email, the phone, the cookie, the token and the sign-in body", () => {
    const scrubbed = scrubErrorEvent({
      // Our reporter's event: its message goes through the text patterns, not a blanket redaction.
      tags: { source: "http" },
      message: `checkout failed for ${CASES.email} (${CASES.phone}, ${CASES.nationalPhone})`,
      request: {
        url: `https://binah.test/reset?token=${CASES.token}`,
        headers: { cookie: CASES.cookie, "user-agent": "kept" },
        data: CASES.authBody,
      },
      user: { id: "u-1", email: CASES.email },
    });
    const text = JSON.stringify(scrubbed);
    for (const value of [CASES.email, CASES.phone, CASES.nationalPhone, CASES.token, "secret-jwt", "hunter22"])
      expect(text).not.toContain(value);
    expect(scrubbed.request.url).toBe("https://binah.test/reset");
    expect(scrubbed.user).toEqual({ id: "u-1" });
  });

  it("a `next` link that carries a code or a token is dropped from free text and from navigations", () => {
    const event = scrubErrorEvent({ tags: { source: "http" }, message: `redirect to /login?next=%2Freset%3Fcode%3D${CASES.token}` });
    expect(JSON.stringify(event)).not.toContain(CASES.token);
    const crumb = scrubErrorBreadcrumb({ category: "navigation", data: { to: `/login?next=/reset?code=${CASES.token}` } });
    expect(crumb.data).toEqual({ to: "/login" });
  });
});

describe("sentry options", () => {
  it("none without NEXT_PUBLIC_SENTRY_DSN: Sentry is never started", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    expect(sentryOptions("sha")).toBeNull();
  });

  it("a DSN under `next dev` (a local .env.local) starts nothing, unless an environment is named", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://key@o0.ingest.sentry.io/0");
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_ENVIRONMENT", "");
    expect(sentryOptions("sha")).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_SENTRY_ENVIRONMENT", "staging");
    expect(sentryOptions("sha")?.environment).toBe("staging");
  });

  it("without a named environment, a Vercel deployment is not called production when it is a preview", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://key@o0.ingest.sentry.io/0");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_ENVIRONMENT", "");
    // The server and the edge read VERCEL_ENV; the browser only has its NEXT_PUBLIC_ copy.
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", "");
    expect(sentryOptions("sha")?.environment).toBe("preview");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", "preview");
    expect(sentryOptions("sha")?.environment).toBe("preview");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", "");
    expect(sentryOptions("sha")?.environment).toBe("production");
  });

  it("with a DSN in production: no personal data by default, the scrubbers wired, tracing off", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://key@o0.ingest.sentry.io/0");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE", "");
    const options = sentryOptions("sha");
    expect(options).toMatchObject({
      release: "sha",
      traceLifecycle: "static",
      beforeSend: scrubErrorEvent,
      beforeSendTransaction: scrubErrorEvent,
      beforeSendSpan: SCRUB_STATIC_SPAN,
      beforeBreadcrumb: scrubErrorBreadcrumb,
    });
    expect(options?.dataCollection).toEqual(SENTRY_DATA_COLLECTION);
    expect(SENTRY_DATA_COLLECTION).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    });
    expect(options?.tracesSampler({})).toBe(0);
  });

  it("the sample rate is bounded to [0, 1], 0 when malformed", () => {
    expect(sampleRate("0.3")).toBe(0.3);
    expect(sampleRate("4")).toBe(1);
    expect(sampleRate("nope")).toBe(0);
  });

  it("a sampled parent never raises the rate; an unsampled one stops the trace", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE", "0");
    expect(tracesSampler({ parentSampled: true })).toBe(0);
    vi.stubEnv("NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE", "0.5");
    expect(tracesSampler({ parentSampled: true })).toBe(0.5);
    expect(tracesSampler({ parentSampled: false })).toBe(0);
  });

  it("with tracing on, a real client sends spans only through the scrubber, and warns about nothing", async () => {
    // Review round 2: Sentry 11 streams spans by default and a streamed span skips
    // `beforeSendTransaction`. A real client (the one this runtime resolves) with a fake transport.
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://key@o0.ingest.sentry.io/0");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_ENVIRONMENT", "");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE", "1");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const options = sentryOptions("sha");
    if (!options) throw new Error("options expected with a DSN in production");
    const sdk = Sentry as unknown as Record<string, unknown>;
    const Client = (sdk.BrowserClient ?? sdk.NodeClient) as new (options: object) => {
      init(): void;
      flush(timeout: number): Promise<boolean>;
      close(timeout: number): Promise<boolean>;
    };
    const bodies: string[] = [];
    const client = new Client({
      ...options,
      integrations: [],
      stackParser: Sentry.defaultStackParser,
      transport: (transportOptions: Parameters<typeof Sentry.createTransport>[0]) =>
        Sentry.createTransport(transportOptions, (request) => {
          bodies.push(typeof request.body === "string" ? request.body : new TextDecoder().decode(request.body));
          return Promise.resolve({ statusCode: 200 });
        }),
    });
    const previous = Sentry.getClient();
    try {
      Sentry.setCurrentClient(client as never);
      client.init();
      // Review round 3: the web vitals name elements by selector in span attributes.
      Sentry.startSpan({ name: "/fr/commandes", op: "pageload", attributes: { ...CASES.pageloadSpan.data } }, () => {
        Sentry.startSpan(
          {
            name: 'main > button.x[aria-label="Rappel de Aicha Ndongo fait"]',
            op: "ui.interaction.click",
            attributes: {
              "user.email": "aicha@example.cm",
              "url.full": "https://binah.test/orders?q=Aicha+Ndongo",
              ...CASES.inpSpan.data,
            },
          },
          () => undefined,
        );
      });
      await client.flush(2000);
    } finally {
      await client.close(0);
      if (previous) Sentry.setCurrentClient(previous);
      vi.unstubAllEnvs();
    }
    const sent = bodies.join("\n");
    expect(sent).toContain("ui.interaction.click");
    expect(sent).toContain("img.cover");
    expect(sent).toContain("browser.web_vital.inp.target");
    expect(sent).not.toContain("Aicha");
    expect(sent).not.toContain("aicha@example.cm");
    const lifecycleWarnings = warn.mock.calls.filter((args) =>
      args.some((arg) => typeof arg === "string" && /traceLifecycle|beforeSendSpan/.test(arg)),
    );
    expect(lifecycleWarnings).toEqual([]);
    warn.mockRestore();
  });
});
