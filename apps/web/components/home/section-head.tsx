import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import type { ReactNode } from "react";

/** The eyebrow of a home section (`.eyebrow` of binah.css). */
export const eyebrowClass = "text-xs font-semibold tracking-[0.12em] text-muted uppercase";

/** A section title (`.h2` of binah.css). */
export const sectionTitleClass = "font-serif text-[42px] leading-[0.95] font-normal tracking-[-0.02em] desktop:text-[clamp(42px,5.2vw,76px)]";

/** A home section's head (`.sechead`): eyebrow, title, and its « … → » link. */
export function SectionHead({ eyebrow, title, more, id }: { eyebrow: ReactNode; title: ReactNode; more?: { href: string; label: string }; id: string }) {
  return (
    <div className="mb-6 flex flex-col items-start gap-6 desktop:mb-9 desktop:flex-row desktop:items-end desktop:justify-between">
      <div>
        <p className={eyebrowClass}>{eyebrow}</p>
        <h2 id={id} className={cn("mt-3 text-ink", sectionTitleClass)}>
          {title}
        </h2>
      </div>
      {more ? (
        <Link
          href={more.href}
          className={cn("inline-flex min-h-11 items-center border-b border-ink text-sm font-medium whitespace-nowrap text-ink no-underline desktop:min-h-0 desktop:pb-0.5", focusRing)}
        >
          {more.label}
        </Link>
      ) : null}
    </div>
  );
}
