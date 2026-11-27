import type { ReactNode } from "react";
import { focusRing } from "../lib/focus.ts";
import { cn } from "../lib/utils.ts";
import type { LinkComponent } from "../lib/link.ts";
import { OfflineIcon } from "./nav-icons.tsx";

/**
 * The product states of the `Etats` board: empty (with a shelf of books, some of
 * them missing), not found (the large serif 404), error (with a retry) and offline
 * (a dark pill). Copy is passed in by the app, in French from its messages.
 */

export type StateAction = { label: string; variant?: "ink" | "accent" | "line" } & (
  | { href: string; onClick?: never }
  | { onClick: () => void; href?: never }
);

const actionClass = (variant: StateAction["variant"] = "line") =>
  cn(
    "inline-flex h-12 items-center justify-center gap-2 rounded-full px-[22px] text-[14.5px] font-medium whitespace-nowrap no-underline",
    "transition-colors active:translate-y-px desktop:h-[46px]",
    focusRing,
    variant === "ink" && "bg-ink text-paper hover:bg-ink-2 hover:text-paper",
    variant === "accent" && "bg-accent text-surface hover:bg-accent-strong hover:text-surface",
    variant === "line" && "bg-transparent text-ink ring-1 ring-line ring-inset hover:bg-surface",
  );

function Actions({ actions, linkAs: A = "a" }: { actions?: StateAction[]; linkAs?: LinkComponent }) {
  if (!actions?.length) return null;
  return (
    <div className="mt-[22px] flex flex-wrap items-center gap-2.5">
      {actions.map((action) =>
        action.href !== undefined ? (
          <A key={action.label} href={action.href} className={actionClass(action.variant)}>
            {action.label}
          </A>
        ) : (
          <button key={action.label} type="button" onClick={action.onClick} className={actionClass(action.variant)}>
            {action.label}
          </button>
        ),
      )}
    </div>
  );
}

type FrameProps = {
  label?: string;
  title: ReactNode;
  description?: ReactNode;
  art?: ReactNode;
  children?: ReactNode;
  role?: "alert" | "status";
  /** `1` when the state is the page itself (a placeholder, the 404); `2` inside a page. */
  level?: 1 | 2;
  className?: string;
};

function Frame({ label, title, description, art, children, role, level = 2, className }: FrameProps) {
  const Heading = level === 1 ? "h1" : "h2";
  return (
    <section role={role} className={cn("border-t-2 border-ink pt-11 pb-12", className)}>
      {label ? <span className="font-mono text-xs font-medium tracking-[0.04em] text-muted uppercase">{label}</span> : null}
      {art}
      <Heading className="mt-[22px] font-serif text-[32px] leading-none font-normal text-ink desktop:text-[40px]">{title}</Heading>
      {description ? <p className="mt-3 max-w-[440px] text-ink-2">{description}</p> : null}
      {children}
    </section>
  );
}

const SPINES = [
  { height: 120, className: "bg-illustration-rose" },
  { height: 96, className: "bg-illustration-indigo" },
  { height: 140, ghost: true },
  { height: 110, className: "bg-sky" },
] as const;

/** A shelf of books with a gap where the missing one would stand; `empty` leaves only outlines. */
export function ShelfArt({ empty = false }: { empty?: boolean }) {
  return (
    <div aria-hidden="true" className="relative mt-[18px] flex h-[170px] items-end gap-2 border-b-8 border-ink pl-2">
      {SPINES.map((spine, index) => (
        <span
          key={index}
          style={{ height: spine.height }}
          className={cn(
            "w-10 rounded-t-cover",
            empty || "ghost" in spine
              ? "border-[1.5px] border-b-0 border-dashed border-ink/25"
              : cn("ring-[1.5px] ring-ink/50 ring-inset", "className" in spine && spine.className),
          )}
        />
      ))}
    </div>
  );
}

export type EmptyStateProps = {
  label?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: StateAction[];
  /** `books`: a shelf with a gap; `empty`: outlines only; `none`: no drawing. */
  art?: "books" | "empty" | "none";
  /** Heading level: `1` when the state is the whole page. */
  level?: 1 | 2;
  linkAs?: LinkComponent;
  className?: string;
};

export function EmptyState({ label, title, description, actions, art = "books", level, linkAs, className }: EmptyStateProps) {
  return (
    <Frame
      level={level}
      label={label}
      title={title}
      description={description}
      art={art === "none" ? null : <ShelfArt empty={art === "empty"} />}
      className={className}
    >
      <Actions actions={actions} linkAs={linkAs} />
    </Frame>
  );
}

export type NotFoundStateProps = Omit<EmptyStateProps, "art">;

export function NotFoundState({ label, title, description, actions, level = 1, linkAs, className }: NotFoundStateProps) {
  return (
    <Frame
      level={level}
      label={label}
      title={title}
      description={description}
      className={className}
      art={
        <div aria-hidden="true" className="mt-[18px] font-serif text-[130px] leading-[0.8] tracking-[-0.04em] text-ink desktop:text-[190px]">
          4<em className="text-accent">0</em>4
        </div>
      }
    >
      <Actions actions={actions} linkAs={linkAs} />
    </Frame>
  );
}

export type ErrorStateProps = {
  label?: string;
  title: ReactNode;
  description?: ReactNode;
  retry: { label: string; onClick: () => void };
  /** A short reference the support can search for (e.g. the error digest). */
  reference?: string;
  className?: string;
};

export function ErrorState({ label, title, description, retry, reference, className }: ErrorStateProps) {
  return (
    <Frame label={label} title={title} description={description} role="alert" className={className}>
      <div className="mt-[22px] flex flex-wrap items-center gap-2.5">
        <button type="button" onClick={retry.onClick} className={actionClass("ink")}>
          {retry.label}
        </button>
        {reference ? <span className="font-mono text-xs text-muted">{reference}</span> : null}
      </div>
    </Frame>
  );
}

export type OfflineStateProps = {
  message: ReactNode;
  retry: { label: string; onClick: () => void };
  className?: string;
};

/** The dark pill shown while the network is gone. */
export function OfflineState({ message, retry, className }: OfflineStateProps) {
  return (
    <div
      role="status"
      className={cn(
        "flex max-w-[440px] items-center gap-3 rounded-full bg-ink/88 py-2.5 pr-3 pl-[18px] text-surface backdrop-blur-md",
        className,
      )}
    >
      <OfflineIcon />
      <span className="flex-1 text-sm">{message}</span>
      <button
        type="button"
        onClick={retry.onClick}
        className="inline-flex h-11 items-center rounded-full bg-paper px-4 text-[13.5px] font-medium text-ink desktop:h-[38px]"
      >
        {retry.label}
      </button>
    </div>
  );
}
