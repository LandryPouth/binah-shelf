import { Logo } from "@binah/ui/components/logo";
import { SkipLink } from "@binah/ui/components/skip-link";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { routes } from "@/lib/navigation";

/** The spines of the book wall, as the board draws them: 22 heights and colours that repeat. */
const WALL_COLOURS = [
  "bg-illustration-rose",
  "bg-illustration-indigo",
  "bg-mist",
  "bg-sky",
  "bg-illustration-sage",
  "bg-ink-2",
  "bg-accent-deep",
  "bg-paper",
  "bg-dot",
  "bg-ok",
] as const;
const WALL = Array.from({ length: 22 }, (_, i) => ({
  height: 48 + ((i * 37) % 44),
  colour: WALL_COLOURS[(i * 7) % WALL_COLOURS.length]!,
}));

/**
 * The full page of the `Connexion` boards, for the pages an emailed link opens (story
 * 02-04): blurred colour blobs, the wall of book spines, the brand row with its way out,
 * and the page's glass sheet (`AccountEmailFrame`) over them. Bottom-aligned on mobile,
 * centred on desktop, as on the boards.
 */
export function ConnexionBackdrop({ signedIn, children }: { signedIn: boolean; children: React.ReactNode }) {
  const t = useTranslations("accountEmails.page");
  const shell = useTranslations("shell");
  return (
    <div className="relative isolate flex min-h-svh flex-col overflow-hidden bg-accent-soft" data-slot="connexion">
      <SkipLink label={shell("skip")} />
      <span aria-hidden className="absolute -top-40 -left-30 -z-10 size-[520px] rounded-full bg-illustration-rose opacity-65 blur-[60px]" />
      <span aria-hidden className="absolute top-20 -right-25 -z-10 size-[460px] rounded-full bg-illustration-indigo opacity-80 blur-[60px]" />
      <span aria-hidden className="absolute -bottom-30 left-[40%] -z-10 size-[380px] rounded-full bg-sky opacity-80 blur-[60px]" />
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 flex h-[70%] items-end gap-[5px] px-[3vw] opacity-90 desktop:h-[62%] desktop:gap-2">
        {WALL.map((spine, index) => (
          <span
            key={index}
            style={{ height: `${spine.height}%` }}
            className={cn("min-w-6 flex-1 rounded-t-wall-spine ring-[1.5px] ring-ink/35 ring-inset", spine.colour)}
          />
        ))}
      </div>
      <header className="mx-auto flex w-full max-w-[1320px] items-center justify-between gap-3 px-[18px] pt-7 desktop:px-10">
        <Link href={routes.home} aria-label={t("logo")} className={cn("flex min-h-11 items-center rounded-full text-ink no-underline", focusRing)}>
          <Logo size={38} />
        </Link>
        <Link
          href={routes.home}
          className={cn(
            "inline-flex h-11 items-center rounded-full bg-paper px-4 text-[13.5px] font-medium text-ink no-underline hover:bg-surface desktop:h-[38px]",
            focusRing,
          )}
        >
          {signedIn ? t("home") : t("withoutAccount")}
        </Link>
      </header>
      <main id="contenu" className="flex flex-1 items-end px-2.5 pt-10 pb-5 desktop:items-center desktop:px-6 desktop:py-16">
        <div className="mx-auto w-full max-w-[452px]">{children}</div>
      </main>
    </div>
  );
}
