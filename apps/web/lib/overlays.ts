"use client";

import { useSearchParams } from "next/navigation";
import { usePathname, useRouter } from "@/i18n/navigation";
import { useCallback } from "react";

/**
 * The global overlays, opened by the address so the back button closes them and a link
 * can open one: `?modal=<name>` for a dialog (a drawer on mobile), `?sheet=<name>` for
 * a side panel (the same drawer on mobile). One modal and one sheet at most at a time;
 * each is mounted once, in `GlobalOverlays`.
 */
export const MODALS = ["login", "signup"] as const;
export type ModalName = (typeof MODALS)[number];
/** Side panels to come (the shelf, the cart); none yet. */
export const SHEETS = [] as const;
export type SheetName = (typeof SHEETS)[number];

/** Parameters an overlay reads besides its name, cleared when it closes. */
const MODAL_PARAMS = ["modal", "next", "social", "social_provider"] as const;
const SHEET_PARAMS = ["sheet"] as const;

type Changes = Record<string, string | null>;

/** `pathname?query` with `changes` applied (`null` removes a parameter). */
export function withParams(pathname: string, search: string, changes: Changes): string {
  const params = new URLSearchParams(search);
  for (const [name, value] of Object.entries(changes)) {
    if (value === null) params.delete(name);
    else params.set(name, value);
  }
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/** A link that opens a modal from `pathname` (`next`: where to go once it is done). */
export function modalHref(pathname: string, search: string, modal: ModalName, extra: Changes = {}): string {
  return withParams(pathname, search, { ...extra, modal });
}

const isModal = (value: string | null): value is ModalName => MODALS.includes(value as ModalName);
const isSheet = (value: string | null): value is SheetName => (SHEETS as readonly string[]).includes(value ?? "");

export function useOverlays() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const search = params.toString();
  // Opening adds a history entry, so Back closes the overlay; closing replaces it, so
  // Back afterwards never reopens what was just closed.
  const go = useCallback(
    (changes: Changes, how: "push" | "replace" = "push") =>
      router[how](withParams(pathname, search, changes), { scroll: false }),
    [router, pathname, search],
  );
  const raw = params.get("modal");
  const rawSheet = params.get("sheet");
  return {
    modal: isModal(raw) ? raw : null,
    sheet: isSheet(rawSheet) ? rawSheet : null,
    params,
    pathname,
    /** Opens (or switches to) a modal; `extra` adds its own parameters, e.g. `{ next: "/cart" }`. */
    openModal: (name: ModalName, extra: Changes = {}) => go({ ...extra, modal: name }),
    openSheet: (name: SheetName) => go({ sheet: name }),
    closeModal: () => go(Object.fromEntries(MODAL_PARAMS.map((name) => [name, null])), "replace"),
    closeSheet: () => go(Object.fromEntries(SHEET_PARAMS.map((name) => [name, null])), "replace"),
    /** The current address without the modal's parameters. */
    hrefWithoutModal: () => withParams(pathname, search, Object.fromEntries(MODAL_PARAMS.map((name) => [name, null]))),
  };
}
