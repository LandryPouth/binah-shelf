import { XIcon } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { cn } from "../lib/utils.ts";
import type { LinkComponent } from "../lib/link.ts";
import { Button, buttonVariants } from "./button.tsx";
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

/** The state actions are the shared buttons (01-03), at the boards' 48 / 46 px height. */
const ACTION_VARIANT = { ink: "ink", accent: "default", line: "outline" } as const;
const ACTION_CLASS = "h-12 gap-2 px-[22px] text-[14.5px] no-underline desktop:h-[46px]";
const actionClass = (variant: StateAction["variant"] = "line") =>
  buttonVariants({ variant: ACTION_VARIANT[variant], className: ACTION_CLASS });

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
          <Button key={action.label} type="button" variant={ACTION_VARIANT[action.variant ?? "line"]} onClick={action.onClick} className={ACTION_CLASS}>
            {action.label}
          </Button>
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

/**
 * A state that is the whole page (`level` 1) fills the screen under the bar: the label
 * stays at the top, the drawing grows into the free height and the words sit at the
 * bottom, so an empty page has the height of a real one instead of a strip of text.
 * Mobile also keeps clear of the tab bar (60 px bar + 24 + 64 px of page padding + the
 * 92 px tab bar; desktop: 70 + 48 + 96).
 */
export const fullPageHeight = "min-h-[calc(100svh-240px)] desktop:min-h-[calc(100svh-214px)]";

function Frame({ label, title, description, art, children, role, level = 2, className }: FrameProps) {
  const Heading = level === 1 ? "h1" : "h2";
  const page = level === 1;
  return (
    <section
      role={role}
      data-page-state={page ? "" : undefined}
      className={cn("border-t-2 border-ink pt-11 pb-12", page && cn("flex flex-col", fullPageHeight), className)}
    >
      {label ? <span className="font-mono text-xs font-medium tracking-[0.04em] text-muted uppercase">{label}</span> : null}
      {page ? <div className="flex flex-1 flex-col justify-end">{art}</div> : art}
      <Heading
        className={cn(
          "mt-[22px] font-serif leading-none font-normal text-ink",
          page ? "text-[40px] desktop:text-[64px]" : "text-[32px] desktop:text-[40px]",
        )}
      >
        {title}
      </Heading>
      {description ? <p className="mt-3 max-w-[440px] text-ink-2">{description}</p> : null}
      {children}
    </section>
  );
}

// Heights as a share of the shelf (170 px in a page, up to 460 px when the state is the page).
const SPINES = [
  { height: 0.7, className: "bg-illustration-rose" },
  { height: 0.56, className: "bg-illustration-indigo" },
  { height: 0.82, ghost: true },
  { height: 0.65, className: "bg-sky" },
] as const;

/**
 * A shelf of books with a gap where the missing one would stand; `empty` leaves only
 * outlines. `tall`: the state is the page, the shelf takes the screen's free height.
 */
export function ShelfArt({ empty = false, tall = false }: { empty?: boolean; tall?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative mt-[18px] flex items-end gap-2 border-b-8 border-ink pl-2 [--shelf:170px]",
        tall && "gap-3 [--shelf:clamp(170px,calc(100svh-560px),460px)] desktop:gap-4",
      )}
      style={{ height: "var(--shelf)" }}
    >
      {SPINES.map((spine, index) => (
        <span
          key={index}
          style={{ height: `calc(var(--shelf) * ${spine.height})` }}
          className={cn(
            "w-10 rounded-t-cover",
            tall && "w-[clamp(40px,7vw,88px)]",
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
      art={art === "none" ? null : <ShelfArt empty={art === "empty"} tall={level === 1} />}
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
        <div
          aria-hidden="true"
          className={cn(
            "mt-[18px] font-serif leading-[0.8] tracking-[-0.04em] text-ink",
            level === 1 ? "text-[clamp(130px,min(42vw,40svh),360px)]" : "text-[130px] desktop:text-[190px]",
          )}
        >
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
  /** `1` when the error replaces the whole page (`error.tsx`). */
  level?: 1 | 2;
  className?: string;
};

export function ErrorState({ label, title, description, retry, reference, level, className }: ErrorStateProps) {
  return (
    <Frame level={level} label={label} title={title} description={description} role="alert" className={className}>
      <div className="mt-[22px] flex flex-wrap items-center gap-2.5">
        <Button type="button" variant="ink" onClick={retry.onClick} className={ACTION_CLASS}>
          {retry.label}
        </Button>
        {reference ? <span className="font-mono text-xs text-muted">{reference}</span> : null}
      </div>
    </Frame>
  );
}

export type NoticePillProps = {
  /** Read with the message by assistive technologies (`role="status"`). */
  label?: string;
  icon: ReactNode;
  message: ReactNode;
  /** The light button of the pill (« Réessayer », « Renvoyer le lien »). */
  action?: { label: string; onClick: () => void; busy?: boolean };
  /** A close button, for a notice the reader may put away. */
  dismiss?: { label: string; onClick: () => void; ref?: Ref<HTMLButtonElement> };
  className?: string;
};

/**
 * The quiet dark pill of the `Etats` board (the offline one), for a notice that floats
 * over the page instead of a warning banner: an icon, one line, a light button, and
 * optionally a close button. It sits above the tab bar, placed by the app's shell.
 */
export function NoticePill({ label, icon, message, action, dismiss, className }: NoticePillProps) {
  return (
    <div
      role="status"
      aria-label={label}
      className={cn(
        "flex max-w-[440px] items-center gap-3 rounded-full glass-dark py-2.5 pr-3 pl-[18px] text-surface",
        dismiss && "gap-2 pr-1.5 desktop:gap-3",
        className,
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 text-sm">{message}</span>
      {action ? (
        <Button
          variant="bare"
          type="button"
          onClick={action.onClick}
          disabled={action.busy}
          aria-busy={action.busy || undefined}
          className="inline-flex h-11 shrink-0 cursor-pointer items-center rounded-full bg-paper px-4 text-[13.5px] font-medium text-ink focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-70 desktop:h-[38px]"
        >
          {action.label}
        </Button>
      ) : null}
      {dismiss ? (
        <Button
          variant="bare"
          ref={dismiss.ref}
          type="button"
          onClick={dismiss.onClick}
          aria-label={dismiss.label}
          className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-surface/80 hover:text-surface focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none desktop:size-[38px]"
        >
          <XIcon aria-hidden className="size-4" />
        </Button>
      ) : null}
    </div>
  );
}

export type OfflineStateProps = {
  message: ReactNode;
  retry: { label: string; onClick: () => void };
  className?: string;
};
export function OfflineState({ message, retry, className }: OfflineStateProps) {
  return <NoticePill icon={<OfflineIcon />} message={message} action={retry} className={className} />;
}
