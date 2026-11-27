import { Logo } from "@binah/ui/components/logo";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { pageFrame } from "@/components/shell/reader-shell";
import { routes } from "@/lib/navigation";

/** The admin desk: a plain bar until epic 10 gives it its own navigation. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations("adminNav");
  return (
    <>
      <header className="sticky top-0 z-50 border-b border-line bg-paper/75 backdrop-blur-lg">
        <div className="mx-auto flex h-15 max-w-[1320px] items-center gap-4 px-[18px] desktop:h-[70px] desktop:px-10">
          <Link href={routes.home} aria-label={t("home")} className="flex min-h-11 items-center text-ink no-underline">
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
