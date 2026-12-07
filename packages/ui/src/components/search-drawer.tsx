"use client";

import { XIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { focusRing } from "../lib/focus.ts";
import { cn } from "../lib/utils.ts";
import { Button } from "./button.tsx";
import { InputGroupInput } from "./input-group.tsx";
import { LiveSearch, type LiveSearchSource } from "./live-search.tsx";
import { SearchIcon } from "./nav-icons.tsx";
import { OverlayDrawer } from "./overlay.tsx";
import { ScrollArea } from "./scroll-area.tsx";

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
 * The phone's search (≤ 700 px, decision of the human, 30/11/2026): the bar's search icon,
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
  return (
    <OverlayDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={labels.title}
      titleClassName="sr-only"
      closeLabel={labels.closeLabel}
      slot="search-drawer"
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        input.current?.focus();
      }}
      className="h-[94dvh] rounded-t-drawer bg-surface pt-3 pb-[env(safe-area-inset-bottom)] text-ink shadow-dialog data-[vaul-drawer-direction=bottom]:max-h-[94dvh]"
    >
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
      inline
      defaultText={defaultValue}
      onLeave={onLeave}
      // Before the first answer the drawer is not an empty box: it says what to type.
      idle={
        labels.hint || idle ? (
          <ScrollArea
            data-slot="search-drawer-idle"
            className="mt-4 flex min-h-0 flex-1 flex-col"
            viewportClassName="h-auto min-h-0 flex-1 px-[18px] pb-6 [&>div]:block!"
          >
            {labels.hint ? (
              <p data-slot="search-drawer-hint" className="text-sm text-muted">
                {labels.hint}
              </p>
            ) : null}
            {idle ? <div className="mt-5">{idle}</div> : null}
          </ScrollArea>
        ) : null
      }
    >
      {(field) => (
        <form
          role="search"
          action={action}
          onSubmit={field.onSubmit}
          className="mx-[18px] flex h-12 shrink-0 items-center gap-2 rounded-full pr-1.5 pl-5 glass-soft focus-within:ring-1 focus-within:ring-accent/50 focus-within:outline-4 focus-within:outline-offset-1 focus-within:outline-accent-soft"
        >
          <InputGroupInput
            {...field.input}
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
            className="h-full min-w-0 appearance-none p-0 text-base text-ink placeholder:font-serif placeholder:text-lg placeholder:text-muted placeholder:italic md:text-base [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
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
            className={cn("grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-mist hover:text-ink", focusRing)}
          >
            <XIcon size={16} strokeWidth={1.8} aria-hidden="true" />
          </Button>
          <Button
            variant="bare"
            type="submit"
            aria-label={labels.submitLabel}
            className={cn("grid size-10 shrink-0 place-items-center rounded-full bg-accent text-surface hover:bg-accent-strong", focusRing)}
          >
            <SearchIcon size={18} />
          </Button>
        </form>
      )}
    </LiveSearch>
  );
}
