"use client";

import { useEffect } from "react";

const TYPING = "input, textarea, select, [contenteditable=''], [contenteditable='true']";

/**
 * The « / » key puts the focus in a search field, unless the person is already typing
 * in a field or holds a modifier. `target` says which field, at the moment of the key.
 */
export function useSlashFocus(target: () => HTMLElement | null): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      const from = event.target instanceof Element ? event.target : null;
      if (from?.closest(TYPING)) return;
      const field = target();
      if (!field) return;
      event.preventDefault();
      field.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [target]);
}
