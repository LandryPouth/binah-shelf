import { useEffect, useRef } from "react";

/**
 * Focus goes back to the element that had it when an overlay opened (the row or button
 * that opened it), even though the overlay is controlled and has no Radix trigger. It is
 * restored as soon as `open` turns false, without waiting for the exit animation.
 *
 * Returns the `onCloseAutoFocus` handler: Radix would otherwise focus its (absent)
 * trigger on unmount and undo it.
 */
export function useReturnFocus(open: boolean) {
  const target = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current && typeof document !== "undefined") {
    target.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  useEffect(() => {
    if (!open && wasOpen.current && target.current?.isConnected) target.current.focus();
    wasOpen.current = open;
  }, [open]);
  return (event: Event) => event.preventDefault();
}
