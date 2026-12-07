import type { ComponentType, ReactNode } from "react";
import { cn } from "../lib/utils.ts";
import { Button } from "./button.tsx";

type LinkProps = { href: string; className?: string; children?: ReactNode };

export type TapRowProps = {
  /** Small grey key above the value (« Recevoir », « L’exemplaire »). */
  label?: ReactNode;
  /** The current value, in strong text. */
  value: ReactNode;
  /** Small grey line under the value (« 1 en route · arrive demain »). */
  hint?: ReactNode;
  /** Right-aligned extra (a fee, a date). */
  extra?: ReactNode;
  className?: string;
} & (
  | { onClick: () => void; href?: never; linkAs?: never }
  | { href: string; onClick?: never; /** The app's link component (next/link); `<a>` by default. */ linkAs?: ComponentType<LinkProps> }
);

const ROW =
  "grid min-h-15 w-full grid-cols-[minmax(0,1fr)_auto_14px] items-center gap-3 border-b border-line py-3 text-left text-inherit no-underline outline-none hover:bg-mist/60 focus-visible:bg-mist/60 focus-visible:ring-2 focus-visible:ring-ring/50";

/**
 * A setting summed up on one line (`.tap` of binah.css): key, value, extra and a chevron.
 * Tapping it opens the detail, usually an `Overlay`. A button with `onClick`, a link
 * with `href`.
 */
export function TapRow(props: TapRowProps) {
  const { label, value, hint, extra, className } = props;
  const content = (
    <>
      <span className="min-w-0">
        {label ? <span className="block text-[12.5px] text-muted">{label}</span> : null}
        <span className="block truncate font-medium">{value}</span>
        {hint ? <span className="block text-[12.5px] text-muted">{hint}</span> : null}
      </span>
      <span className="text-[13px] whitespace-nowrap text-muted">{extra}</span>
      <span
        data-slot="tap-row-chevron"
        aria-hidden="true"
        className="size-2 rotate-45 justify-self-center border-t-[1.6px] border-r-[1.6px] border-muted"
      />
    </>
  );
  if (props.href !== undefined) {
    const Link = props.linkAs ?? "a";
    return (
      <Link href={props.href} className={cn(ROW, className)}>
        {content}
      </Link>
    );
  }
  return (
    <Button variant="bare" type="button" onClick={props.onClick} className={cn(ROW, "cursor-pointer bg-transparent", className)}>
      {content}
    </Button>
  );
}
