"use client";

import { XIcon } from "lucide-react";
import { useRef, useState } from "react";
import { useReturnFocus } from "../hooks/use-return-focus.ts";
import { focusRing } from "../lib/focus.ts";
import { cn } from "../lib/utils.ts";
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from "./drawer.tsx";
import { LiveSearch, type LiveSearchSource } from "./live-search.tsx";
import { SearchIcon } from "./nav-icons.tsx";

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
  /** What the page is showing results for, put back in the field. */
  defaultValue?: string;
};

/** Never drawn, last in the tab order, shown when focused (as the Overlay's). */
const hiddenClose =
  "sr-only rounded-full bg-mist font-medium text-ink focus-visible:not-sr-only focus-visible:absolute focus-visible:top-3 focus-visible:right-3 focus-visible:inline-flex focus-visible:h-11 focus-visible:items-center focus-visible:px-4 focus-visible:ring-2 focus-visible:ring-accent";

/**
 * The phone's search (≤ 700 px, decision of the human, 30/11/2026): the bar's search icon,
 * the home's hero field and every other search entry only open this drawer. It holds the
 * search field at its top — focused on open, so the keyboard comes up — and the live
 * results right under it (`LiveSearch inline`), so the keyboard never covers them. The
 * drawer of the shared Overlay (vaul, bottom, handle, focus trapped, Escape, the backdrop
 * and a swipe close it, focus back on the trigger), nearly full height. Enter or the
 * magnifier submits to `action` (the full results).
 */
export function SearchDrawer({ open, onOpenChange, source, action, labels, defaultValue = "" }: SearchDrawerProps) {
  const returnFocus = useReturnFocus(open);
  const input = useRef<HTMLInputElement | null>(null);
  const [typed, setTyped] = useState(defaultValue !== "");
  return (
    <Drawer open={open} onOpenChange={onOpenChange} autoFocus>
      <DrawerContent
        data-overlay-mode="drawer"
        data-slot="search-drawer"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          input.current?.focus();
        }}
        onCloseAutoFocus={returnFocus}
        className="h-[94dvh] rounded-t-drawer bg-surface pt-3 pb-[env(safe-area-inset-bottom)] text-ink shadow-dialog data-[vaul-drawer-direction=bottom]:max-h-[94dvh]"
      >
        <DrawerTitle className="sr-only">{labels.title}</DrawerTitle>
        <LiveSearch source={source} inline>
          {(field) => (
            <form
              role="search"
              action={action}
              onSubmit={field.onSubmit}
              className="mx-[18px] flex h-12 shrink-0 items-center gap-2 rounded-full pr-1.5 pl-5 glass-soft focus-within:ring-1 focus-within:ring-accent/50 focus-within:outline-4 focus-within:outline-offset-1 focus-within:outline-accent-soft"
            >
              <input
                {...field.input}
                ref={(node) => {
                  input.current = node;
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
                className="h-full min-w-0 flex-1 appearance-none border-0 bg-transparent text-base text-ink outline-none placeholder:font-serif placeholder:text-lg placeholder:text-muted placeholder:italic [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
              />
              <button
                type="button"
                aria-label={labels.clearLabel}
                hidden={!typed}
                onClick={() => {
                  const node = input.current;
                  if (!node) return;
                  node.value = "";
                  // As after a key: the cross hides, the live results let go of the old text.
                  node.dispatchEvent(new Event("input", { bubbles: true }));
                  node.focus();
                }}
                className={cn("grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-mist hover:text-ink", focusRing)}
              >
                <XIcon size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
              <button
                type="submit"
                aria-label={labels.submitLabel}
                className={cn("grid size-10 shrink-0 place-items-center rounded-full bg-accent text-surface hover:bg-accent-strong", focusRing)}
              >
                <SearchIcon size={18} />
              </button>
            </form>
          )}
        </LiveSearch>
        {labels.hint ? (
          // Before the first answer the drawer is not an empty box: it says what to type. Hidden once results show.
          <p data-slot="search-drawer-hint" className="mx-[18px] mt-4 text-sm text-muted [[data-slot=live-search-results]~&]:hidden">
            {labels.hint}
          </p>
        ) : null}
        <DrawerClose className={hiddenClose}>{labels.closeLabel}</DrawerClose>
      </DrawerContent>
    </Drawer>
  );
}
