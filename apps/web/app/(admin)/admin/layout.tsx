import { Logo } from "@binah/ui/components/logo";
import { SkipLink } from "@binah/ui/components/skip-link";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { pageFrame } from "@/components/shell/reader-shell";
import { routes } from "@/lib/navigation";

// The desk is never indexed. Access control lives in each page and in the API (epic 10),
// not in this layout: a layout does not run again on client-side navigation.
export const metadata: Metadata = { robots: { index: false, follow: false } };

/** The admin desk: a plain bar until epic 10 gives it its own navigation. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations("adminNav");
  const shell = useTranslations("shell");
  return (
    <>
      <SkipLink label={shell("skip")} />
      <header className="sticky top-0 z-50 border-b border-line bg-paper/75 backdrop-blur-lg">
        <div className="mx-auto flex h-15 max-w-[1320px] items-center gap-4 px-[18px] desktop:h-[70px] desktop:px-10">
          <Link href={routes.home} aria-label={t("home")} className={cn("flex min-h-11 items-center rounded-full text-ink no-underline", focusRing)}>
            <Logo size={36} variant="mark" />
          </Link>
          <span className="font-serif text-[22px] text-ink">{t("title")}</span>
        </div>
      </header>
      <main id="contenu" className={pageFrame}>
        {children}
      </main>
    </>
  );
}
