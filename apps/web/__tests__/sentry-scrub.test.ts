import { ERROR_SCRUB_CASES as CASES, scrubErrorBreadcrumb, scrubErrorEvent } from "@binah/shared";
import { describe, expect, it, vi } from "vitest";
import { SENTRY_DATA_COLLECTION, sentryOptions } from "@/lib/sentry-options";
import { sampleRate, tracesSampler } from "@/lib/sentry-tracing";

describe("the web's error scrubber (the cases the API's scrubber runs too)", () => {
  it("removes the email, the phone, the cookie, the token and the sign-in body", () => {
    const scrubbed = scrubErrorEvent({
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
    const event = scrubErrorEvent({ message: `redirect to /login?next=%2Freset%3Fcode%3D${CASES.token}` });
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

  it("with a DSN in production: no personal data by default, the scrubbers wired, tracing off", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://key@o0.ingest.sentry.io/0");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE", "");
    const options = sentryOptions("sha");
    expect(options).toMatchObject({ release: "sha", beforeSend: scrubErrorEvent, beforeBreadcrumb: scrubErrorBreadcrumb });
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
});
