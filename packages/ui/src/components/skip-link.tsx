import { focusRing } from "../lib/focus.ts";
import { cn } from "../lib/utils.ts";

/**
 * « Aller au contenu »: the first stop of the keyboard, hidden until it is focused,
 * jumping over the navigation to the page's `<main id="contenu">`.
 */
export function SkipLink({ label, target = "contenu" }: { label: string; target?: string }) {
  return (
    <a
      href={`#${target}`}
      className={cn(
        "sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:inline-flex focus:h-11",
        "focus:items-center focus:rounded-full focus:bg-ink focus:px-5 focus:text-sm focus:font-medium focus:text-paper focus:no-underline",
        focusRing,
      )}
    >
      {label}
    </a>
  );
}
