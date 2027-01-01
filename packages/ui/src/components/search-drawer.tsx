"use client";

import { ArrowRightIcon, XIcon } from "lucide-react";
import { useIsDesktop } from "../hooks/use-is-desktop.ts";
import { useReturnFocus } from "../hooks/use-return-focus.ts";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { focusRing } from "../lib/focus.ts";
import { cn } from "../lib/utils.ts";
import { Button } from "./button.tsx";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "./dialog.tsx";
import { InputGroupInput } from "./input-group.tsx";
import { LiveSearch, type LiveSearchSource } from "./live-search.tsx";
import { SearchIcon } from "./nav-icons.tsx";
import { hiddenClose, OverlayDrawer } from "./overlay.tsx";

export type SearchDrawerLabels = {
  /** The drawer's name, read by screen readers (« Rechercher »). */
  title: string;
  /** Names the field. */
  label: string;
  placeholder: string;
  /** Names the round submit button. */
  submitLabel: string;
  /** Names the cross that empties the field. */
  clearLabel: string;
  /** Names the close button (never drawn; Escape, the backdrop and the handle close). */
  closeLabel: string;
  /** The key that closes, shown in the field on a computer: « Échap ». */
  closeKey?: string;
  /** Under the field before an answer: « Un titre, un auteur, une matière… ». */
  hint?: string;
};

export type SearchDrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  source: LiveSearchSource;
  /** Where the form submits `q` (the full results). */
  action: string;
  labels: SearchDrawerLabels;
  /** What the page is showing results for, put back in the field (and its results under it) at each opening. */
  defaultValue?: string;
  /** Under the hint before typing: what the idle search page offers (the app's suggestions and recent searches). */
  idle?: ReactNode;
};

/**
 * The page's search, opened by every entry that is only a trigger: on a computer, a modal near the
 * top of the screen (owner's request of 01/01/2027: the home's hero), its results in two columns.
 *
 * The phone's (≤ 700 px, decision of the human, 30/11/2026): the bar's search icon,
 * the home's hero field and every other search entry only open this drawer. It holds the
 * search field at its top — focused on open, so the keyboard comes up — and the live
 * results right under it (`LiveSearch inline`), so the keyboard never covers them. The
 * shared Overlay's drawer (`OverlayDrawer`: vaul, bottom, handle, focus trapped, Escape, the
 * backdrop and a swipe close it, focus back on the trigger), nearly full height. Enter or
 * the magnifier submits to `action` (the full results); leaving for a row, « Voir les N
 * résultats » or a submit closes it, even when the address keeps its path (review 06-05).
 */
export function SearchDrawer({ open, onOpenChange, source, action, labels, defaultValue = "", idle }: SearchDrawerProps) {
  const input = useRef<HTMLInputElement | null>(null);
  // Each opening starts afresh from `defaultValue`: vaul may keep the content mounted between
  // a close and the next opening (its exit animation), so the field is keyed by the opening.
  const [opening, setOpening] = useState({ count: 0, open });
  if (open !== opening.open) setOpening({ count: opening.count + (open ? 1 : 0), open });
  const desktop = useIsDesktop();
  const returnFocus = useReturnFocus(open);
  const content = (
    <SearchDrawerField
      key={opening.count}
      source={source}
      action={action}
      labels={labels}
      defaultValue={defaultValue}
      idle={idle}
      inputRef={input}
      onLeave={() => onOpenChange(false)}
    />
  );
  const focusField = (event: Event) => {
    event.preventDefault();
    input.current?.focus();
  };
  if (desktop)
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          showCloseButton={false}
          aria-describedby={undefined}
          onOpenAutoFocus={focusField}
          onCloseAutoFocus={returnFocus}
          data-slot="search-dialog"
          className="top-[max(24px,9svh)] flex h-[min(566px,calc(100svh-48px))] motion-safe:transition-[height] motion-safe:duration-300 motion-safe:ease-out has-data-[slot=live-search-results]:h-[min(620px,calc(100svh-48px))] w-full max-w-[min(940px,calc(100%-48px))] translate-y-0 flex-col gap-0 bg-surface px-0 overflow-hidden pt-3 pb-0 text-ink shadow-dialog ring-0 sm:max-w-[min(940px,calc(100%-48px))]"
        >
          <DialogTitle className="sr-only">{labels.title}</DialogTitle>
          {content}
          <DialogClose data-slot="overlay-close" className={hiddenClose}>
            {labels.closeLabel}
          </DialogClose>
        </DialogContent>
      </Dialog>
    );
  return (
    <OverlayDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={labels.title}
      titleClassName="sr-only"
      closeLabel={labels.closeLabel}
      slot="search-drawer"
      onOpenAutoFocus={focusField}
      className="h-auto has-data-[slot=live-search-results]:h-[94dvh] rounded-t-drawer bg-surface pt-3 pb-[env(safe-area-inset-bottom)] text-ink shadow-dialog data-[vaul-drawer-direction=bottom]:max-h-[94dvh]"
    >
      {content}
    </OverlayDrawer>
  );
}

function SearchDrawerField({
  source,
  action,
  labels,
  defaultValue,
  idle,
  inputRef,
  onLeave,
}: {
  source: LiveSearchSource;
  action: string;
  labels: SearchDrawerLabels;
  defaultValue: string;
  idle: ReactNode;
  inputRef: RefObject<HTMLInputElement | null>;
  onLeave: () => void;
}) {
  const [typed, setTyped] = useState(defaultValue !== "");
  // Mounted at each opening (keyed): the field takes the focus, so the keyboard comes up, even
  // when the drawer reopens before its exit animation ended (its content still mounted, so the
  // focus scope does not run `onOpenAutoFocus` again).
  useEffect(() => inputRef.current?.focus(), [inputRef]);
  return (
    <LiveSearch
      source={source}
      defaultText={defaultValue}
      onLeave={onLeave}
      // Before the first answer the drawer is not an empty box: it says what to type.
      idle={
        idle ??
        (labels.hint ? (
          <p data-slot="search-drawer-hint" className="px-[18px] pt-4 pb-6 text-sm text-muted desktop:px-8">
            {labels.hint}
          </p>
        ) : null)
      }
    >
      {(field) => (
        <form
          role="search"
          action={action}
          onSubmit={field.onSubmit}
          // No box: the words stand on a fine line.
          className="mx-[18px] flex h-16 shrink-0 items-center gap-3 border-b border-line-strong desktop:mx-8 desktop:h-[68px]"
        >
          <SearchIcon size={20} className="shrink-0 text-ink" />
          <InputGroupInput
            {...field.input}
            // Opened with a search already made: the next key replaces it.
            onFocus={(event) => event.currentTarget.select()}
            ref={(node) => {
              inputRef.current = node;
              field.input.ref(node);
            }}
            defaultValue={defaultValue}
            type="search"
            name="q"
            aria-label={labels.label}
            placeholder={labels.placeholder}
            onInput={(event) => {
              field.input.onInput(event);
              setTyped(event.currentTarget.value !== "");
            }}
            className="h-full min-w-0 appearance-none p-0 font-serif text-[21px] tracking-[-0.01em] text-ink placeholder:text-muted caret-accent md:text-[26px] [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
          />
          <Button
            variant="bare"
            type="button"
            aria-label={labels.clearLabel}
            hidden={!typed}
            onClick={() => {
              const node = inputRef.current;
              if (!node) return;
              node.value = "";
              // As after a key: the cross hides, the live results let go of the old text.
              node.dispatchEvent(new Event("input", { bubbles: true }));
              node.focus();
            }}
            className={cn("grid size-11 shrink-0 place-items-center desktop:size-9 rounded-full text-muted hover:bg-mist hover:text-ink", focusRing)}
          >
            <XIcon size={16} strokeWidth={1.8} aria-hidden="true" />
          </Button>
          {/* How to leave, said where the eye is; the dialog's own close button serves the keyboard. */}
          {labels.closeKey && !typed ? (
            <Button variant="bare" type="button" tabIndex={-1} aria-hidden="true" onClick={onLeave} className="hidden h-8 shrink-0 rounded-full px-3 text-[13px] text-muted hover:bg-mist hover:text-ink desktop:flex desktop:items-center">
              {labels.closeKey}
            </Button>
          ) : null}
          <Button
            variant="bare"
            type="submit"
            aria-label={labels.submitLabel}
            className={cn("grid size-11 shrink-0 place-items-center rounded-full bg-accent text-surface hover:bg-accent-strong", focusRing)}
          >
            <ArrowRightIcon size={19} strokeWidth={1.8} aria-hidden="true" />
          </Button>
        </form>
      )}
    </LiveSearch>
  );
}
