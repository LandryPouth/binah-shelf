"use client";

import { useSyncExternalStore } from "react";

/**
 * A phone's on-screen keyboard shrinks the visual viewport, not the layout one (Chrome's
 * default `interactive-widget=resizes-visual`, and Safari): what it covers is the layout
 * viewport's height minus the visual viewport's bottom edge. Below this many pixels it is
 * a browser bar moving, not a keyboard.
 */
export const KEYBOARD_MIN_PX = 120;

const EDITABLE = "input:not([type=checkbox],[type=radio],[type=button],[type=submit]), textarea, [contenteditable=''], [contenteditable='true']";

/** Pixels of the layout viewport hidden under the keyboard (0 without one, or when zoomed in). */
export function keyboardInset(win: Window = window): number {
  const viewport = win.visualViewport;
  if (!viewport || viewport.scale > 1.01) return 0;
  // The layout viewport's height: the root's client height, which the keyboard leaves alone
  // (innerHeight follows the visual viewport in some browsers).
  const layout = win.document.documentElement.clientHeight || win.innerHeight;
  const covered = Math.round(layout - (viewport.offsetTop + viewport.height));
  return covered >= KEYBOARD_MIN_PX ? covered : 0;
}

function subscribe(onChange: () => void) {
  const viewport = window.visualViewport;
  viewport?.addEventListener("resize", onChange);
  viewport?.addEventListener("scroll", onChange);
  window.addEventListener("resize", onChange);
  // Focus moving in or out of a field: the keyboard follows, the store re-reads.
  document.addEventListener("focusin", onChange);
  document.addEventListener("focusout", onChange);
  return () => {
    viewport?.removeEventListener("resize", onChange);
    viewport?.removeEventListener("scroll", onChange);
    window.removeEventListener("resize", onChange);
    document.removeEventListener("focusin", onChange);
    document.removeEventListener("focusout", onChange);
  };
}

/**
 * The height, in CSS pixels, of the on-screen keyboard while a text field has the focus;
 * 0 otherwise, on the server and on a computer. Follows rotation and the keyboard's own
 * resizing (visual viewport events).
 */
export function useKeyboardInset(): number {
  return useSyncExternalStore(
    subscribe,
    () => (document.activeElement?.matches(EDITABLE) ? keyboardInset() : 0),
    () => 0,
  );
}

/** Whether a phone's keyboard is up over the page (story 06-05: the tab bar steps aside). */
export function useKeyboardOpen(): boolean {
  return useKeyboardInset() > 0;
}
