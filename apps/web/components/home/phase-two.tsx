import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { sectionTitleClass } from "./section-head";
import { cn } from "@binah/ui/lib/utils";

/** The blurred spines behind the band: illustration colours, decoration only. */
const BLOBS = [
  "left-[6%] -top-10 h-[420px] w-[120px] rotate-[14deg] bg-illustration-rose",
  "left-[34%] top-20 h-[380px] w-[140px] -rotate-[10deg] bg-sky",
  "left-[62%] -top-[60px] h-[460px] w-[110px] rotate-[8deg] bg-illustration-indigo",
  "left-[86%] top-[60px] h-[360px] w-[130px] -rotate-[16deg] bg-illustration-sage",
] as const;

/**
 * The Phase 2 teaser (board Main): clips, events and the map, announced and marked
 * « Phase 2 ». Static, and not links: none of it is built (RULES: Phase 2 is not built).
 */
export function PhaseTwo() {
  const t = useTranslations("home.phase2");
  return (
    <section aria-labelledby="phase-2" className="pb-20 desktop:pb-[110px]">
      <div className="relative isolate overflow-hidden rounded-drawer bg-ink px-[22px] py-8 desktop:p-14">
        {BLOBS.map((blob) => (
          <span key={blob} aria-hidden="true" className={cn("absolute -z-10 rounded-drawer opacity-50 blur-[2px]", blob)} />
        ))}
        <span className="inline-flex rounded-full bg-phase2-soft px-3 py-1 text-xs font-semibold text-phase2">{t("badge")}</span>
        <h2 id="phase-2" className={cn("mt-4 max-w-[760px] text-paper", sectionTitleClass)}>
          {t("title")}
        </h2>
        <ul className="mt-10 grid gap-4 desktop:grid-cols-3 desktop:gap-6">
          <Teaser title={t("clips.title")} body={t("clips.body")}>
            <rect x="5" y="3" width="14" height="18" rx="3" />
            <path d="m10.5 9 4 3-4 3Z" fill="currentColor" />
          </Teaser>
          <Teaser title={t("events.title")} body={t("events.body")}>
            <rect x="3.5" y="5" width="17" height="15" rx="3" />
            <path d="M3.5 10h17M8 3v4M16 3v4" />
          </Teaser>
          <Teaser title={t("map.title")} body={t("map.body")}>
            <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" />
            <circle cx="12" cy="9.5" r="2.5" />
          </Teaser>
        </ul>
      </div>
    </section>
  );
}

function Teaser({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <li className="flex flex-col gap-3 rounded-drawer p-[26px] text-paper glass-dark desktop:min-h-60">
      <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        {children}
      </svg>
      <h3 className="font-serif text-[28px] leading-[1.05]">{title}</h3>
      <p className="text-paper/80">{body}</p>
    </li>
  );
}
