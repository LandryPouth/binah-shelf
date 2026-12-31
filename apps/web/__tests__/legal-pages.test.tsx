import { setViewport } from "@binah/ui/test/viewport";
import { TERMS_VERSION } from "@binah/shared";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "../messages/en.json";
import fr from "../messages/fr.json";
import type { Publisher } from "@/lib/publisher";
import { leafKeys, messageAt, type MessageTree } from "./text-checks";

/** Story 13-03: `/legal/terms`, `/legal/privacy`, `/legal/notice`, `/legal/cookies`, and the footer's links. */
const page = vi.hoisted(() => ({ locale: "fr" as "fr" | "en" }));
vi.mock("next-intl/server", async () => {
  const { createTranslator: translator } = await import("next-intl");
  const all = { fr: (await import("../messages/fr.json")).default, en: (await import("../messages/en.json")).default };
  return {
    getLocale: async () => page.locale,
    getTranslations: async (namespace: string | { namespace: string }) =>
      translator({ locale: page.locale, messages: all[page.locale], namespace: (typeof namespace === "string" ? namespace : namespace.namespace) as "legal" }),
  };
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/legal/terms",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));

const { LegalPage } = await import("@/components/legal/legal-page");
const { default: LegalRoute } = await import("@/app/[locale]/(reader)/legal/[document]/page");
const { ReaderShell } = await import("@/components/shell/reader-shell");

const DOCUMENTS = ["terms", "privacy", "notice", "cookies"] as const;
const TITLES = {
  fr: { terms: "Conditions d’utilisation et de vente", privacy: "Politique de confidentialité", notice: "Mentions légales", cookies: "Cookies" },
  en: { terms: "Terms of use and sale", privacy: "Privacy policy", notice: "Legal notice", cookies: "Cookies" },
} as const;
const DATE = { fr: "30 déc. 2026", en: "30 Dec 2026" } as const;
const BANNER = { fr: "Version provisoire, en cours de relecture", en: "Draft version, under review" } as const;
const PLACEHOLDER = { fr: "À compléter", en: "To be completed" } as const;

async function show(document: (typeof DOCUMENTS)[number], locale: "fr" | "en" = "fr", publisher?: Publisher) {
  page.locale = locale;
  const tree = await LegalPage({ document, publisher });
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "fr" ? fr : en}>
      {tree}
    </NextIntlClientProvider>,
  );
}

beforeEach(() => setViewport(390));

describe("the legal pages (story 13-03)", () => {
  it.each(DOCUMENTS.flatMap((document) => (["fr", "en"] as const).map((locale) => [document, locale] as const)))(
    "%s in %s shows its title, its version and date, the draft line and every section",
    async (document, locale) => {
      const { container } = await show(document, locale);
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(TITLES[locale][document]);
      expect(container).toHaveTextContent(`Version ${TERMS_VERSION}`);
      expect(container).toHaveTextContent(DATE[locale]);
      expect(screen.getByText(BANNER[locale])).toBeInTheDocument();
      const sections = Object.values((locale === "fr" ? fr : en).legal[document].sections) as { title: string }[];
      expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual(
        expect.arrayContaining(sections.map((section) => section.title)),
      );
    },
  );

  it("the route shows the page asked for, and any other name is unknown", async () => {
    const route = await LegalRoute({ params: Promise.resolve({ document: "cookies" }) });
    expect(route.props).toMatchObject({ document: "cookies" });
    await expect(LegalRoute({ params: Promise.resolve({ document: "secrets" }) })).rejects.toThrow("NOT_FOUND");
  });

  it("the notice says « À compléter » for every identity field the owner has not given", async () => {
    await show("notice");
    expect(screen.getAllByText(PLACEHOLDER.fr)).toHaveLength(4);
  });

  it("once filled, the publisher's identity is shown, on the notice and as the contact of the privacy policy", async () => {
    const publisher = { name: "Aïcha N.", address: "BP 12, Yaoundé", publicationDirector: "Paul E.", contact: "ecrire@binah.test", lawyerReviewedOn: null };
    const notice = await show("notice", "fr", publisher);
    for (const value of [publisher.name, publisher.address, publisher.publicationDirector, publisher.contact]) {
      expect(notice.getByText(value)).toBeInTheDocument();
    }
    notice.unmount();
    const privacy = await show("privacy", "fr", publisher);
    expect(privacy.getByText(publisher.contact)).toBeInTheDocument();
  });

  it("the draft line goes once the lawyer's review is recorded", async () => {
    await show("terms", "fr", { name: null, address: null, publicationDirector: null, contact: null, lawyerReviewedOn: "2027-01-15" });
    expect(screen.queryByText(BANNER.fr)).toBeNull();
  });

  it("no em dash in what a reader reads, in the pages nor around the acceptance", () => {
    for (const catalogue of [fr, en] as unknown as MessageTree[]) {
      const keys = leafKeys(catalogue).filter((key) => /^(legal|terms)\.|^auth\.signup\.|^footer\.|^errors\.TERMS_|^auth\.errors\.termsRequired/.test(key));
      expect(keys.length).toBeGreaterThan(50);
      expect(keys.filter((key) => messageAt(catalogue, key)?.includes("—"))).toEqual([]);
    }
  });
});

describe("the footer (story 13-03)", () => {
  it.each([
    ["fr", ["Conditions d’utilisation", "Confidentialité", "Mentions légales", "Cookies"]],
    ["en", ["Terms of use", "Privacy", "Legal notice", "Cookies"]],
  ] as const)("links the four pages in %s", (locale, labels) => {
    render(
      <NextIntlClientProvider locale={locale} messages={locale === "fr" ? fr : en}>
        <ReaderShell>
          <p>page</p>
        </ReaderShell>
      </NextIntlClientProvider>,
    );
    const footer = within(screen.getByRole("contentinfo"));
    expect(labels.map((name) => footer.getByRole("link", { name }).getAttribute("href"))).toEqual([
      "/legal/terms",
      "/legal/privacy",
      "/legal/notice",
      "/legal/cookies",
    ]);
  });
});
