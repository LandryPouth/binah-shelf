"use client";

import { useEffect } from "react";

const TYPING = "input, textarea, select, [contenteditable=''], [contenteditable='true']";

/**
 * The « / » key opens the search, unless the person is already typing in a field or holds a
 * modifier. `target` says what to open, at the moment of the key (null: nothing, the key is left).
 */
export function useSlashFocus(target: () => (() => void) | null): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      const from = event.target instanceof Element ? event.target : null;
      if (from?.closest(TYPING)) return;
      const open = target();
      if (!open) return;
      event.preventDefault();
      open();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [target]);
}
