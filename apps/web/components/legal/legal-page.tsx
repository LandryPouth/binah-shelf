import { TERMS_DATE, TERMS_VERSION } from "@binah/shared";
import { Badge } from "@binah/ui/components/badge";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { getFormat } from "@/lib/format-server";
import { type Publisher, PUBLISHER } from "@/lib/publisher";
import type { LegalDocument } from "./documents";

/**
 * One legal page (story 13-03), in the reading layout of `/help`: the title, the version and its
 * date, the draft line until a lawyer's review is recorded (`lib/publisher.ts`), then the sections
 * of `legal.<document>.sections`, each a heading beside its paragraphs and list. The publisher's
 * identity is never written in the messages: « À compléter » until the owner gives it.
 */
type Section = { title: string; text?: Record<string, string>; items?: Record<string, string> };

const IDENTITY = ["name", "address", "publicationDirector", "contact"] as const;

export async function LegalPage({ document, publisher = PUBLISHER }: { document: LegalDocument; publisher?: Publisher }) {
  const t = await getTranslations("legal");
  const format = await getFormat();
  // check-messages-ignore: LegalDocument names the four groups of `legal` (documents.ts)
  const sections = t.raw(`${document}.sections`) as Record<string, Section>;
  const given = (field: (typeof IDENTITY)[number]) => publisher[field] ?? t("placeholder");

  return (
    <div data-slot="legal-page" className="pb-8">
      <h1 className="font-serif text-[40px] leading-[1.02] text-balance text-ink desktop:text-[64px]">
        {/* check-messages-ignore: LegalDocument names the four groups of `legal` (documents.ts) */}
        {t(`${document}.title`)}
      </h1>
      <p className="mt-3 max-w-[720px] text-[15px] text-ink-2">
        {/* check-messages-ignore: LegalDocument names the four groups of `legal` (documents.ts) */}
        {t(`${document}.lead`)}
      </p>
      <div className="mt-4 mb-10 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-muted">
        <p>{t("version", { version: TERMS_VERSION, date: format.calendarDay(TERMS_DATE, { year: true }) })}</p>
        {publisher.lawyerReviewedOn === null ? (
          <Badge variant="outline" className="h-auto py-1 whitespace-normal">
            {t("provisional")}
          </Badge>
        ) : null}
      </div>

      {document === "notice" ? (
        <Block title={t("identity.title")}>
          <dl className="grid gap-4">
            {IDENTITY.map((field) => (
              <div key={field}>
                <dt className="text-[13px] text-muted">
                  {/* check-messages-ignore: IDENTITY names four keys of `legal.identity` */}
                  {t(`identity.${field}`)}
                </dt>
                <dd className="text-ink">{given(field)}</dd>
              </div>
            ))}
          </dl>
        </Block>
      ) : null}

      {Object.entries(sections).map(([key, section]) => (
        <Block key={key} title={section.title}>
          {Object.entries(section.text ?? {}).map(([line, text]) => (
            <p key={line}>{text}</p>
          ))}
          {section.items ? (
            <ul className="list-disc space-y-2 pl-5 marker:text-muted">
              {Object.entries(section.items).map(([line, text]) => (
                <li key={line}>{text}</li>
              ))}
            </ul>
          ) : null}
        </Block>
      ))}

      {document === "privacy" ? (
        <Block title={t("writeTitle")}>
          <p className="break-words text-ink">{given("contact")}</p>
        </Block>
      ) : null}
    </div>
  );
}

/** A heading beside its text on a computer, above it on a phone, under a rule. No card. */
function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 border-t-2 border-ink pt-5 pb-9 desktop:grid-cols-[260px_minmax(0,1fr)] desktop:gap-14">
      <h2 className="font-serif text-[24px] leading-[1.1] text-ink desktop:text-[28px]">{title}</h2>
      <div className="grid max-w-[720px] content-start gap-3 text-[15px] leading-relaxed break-words text-ink-2">{children}</div>
    </section>
  );
}
