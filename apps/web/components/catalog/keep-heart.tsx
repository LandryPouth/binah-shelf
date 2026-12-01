"use client";

import { HeartIcon } from "@binah/ui/components/nav-icons";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { type Ref, useEffect, useState } from "react";
import { toast } from "sonner";
import { useOverlays } from "@/lib/overlays";
import { type ShelfError, setKept } from "@/lib/shelf";

/**
 * The heart of boards Livre and Favoris (`.fav`): a round glass button, filled in the accent
 * when the copy is kept. 44 px on a phone; the board's 34 px on desktop, with its touch area
 * kept at 44 px around it. `pressed`: a toggle (`aria-pressed`, the book page), whose `label`
 * stays the same whatever the state (« Garder sur mon étagère », pressed or not); without it, a
 * plain action whose `label` says what a tap does (the shelf's « Retirer « … » de mon étagère »).
 */
export function HeartButton({
  filled,
  label,
  pressed,
  onClick,
  className,
  ref,
}: {
  filled: boolean;
  label: string;
  pressed?: boolean;
  onClick: () => void;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "inline-flex size-11 cursor-pointer items-center justify-center rounded-full glass desktop:size-[34px]",
        "after:absolute after:-inset-[5px] after:rounded-full after:content-['']",
        focusRing,
        filled ? "text-accent" : "text-ink",
        className,
      )}
    >
      <HeartIcon filled={filled} size={16} />
    </button>
  );
}

/** Said on `window` when a heart turns, so the same copy's other hearts on the page follow. */
const KEPT_EVENT = "binah:shelf-kept";
type KeptChange = { listingId: string; kept: boolean };

/**
 * One copy's requests, while some are on their way: `confirmed`, what the API holds as far as
 * we know; `wanted`, the state the reader last tapped. One request at a time per copy, so a PUT
 * and a DELETE never race (the slower one landing last would win).
 */
type Sync = { confirmed: boolean; wanted: boolean };
const syncs = new Map<string, Sync>();

/**
 * Asks the API for the copy's `wanted` state; taps during a request only move `wanted`, and
 * the latest is sent once that request settles, if it still differs. A refusal of the state
 * still wanted turns the hearts back to `confirmed` and calls `refused`; one already tapped
 * over is dropped. The entry goes when nothing is left to send, so a later page starts from
 * the server's state again.
 */
async function sync(listingId: string, state: Sync, turn: (kept: boolean) => void, refused: (error: ShelfError) => void) {
  try {
    while (state.wanted !== state.confirmed) {
      const target = state.wanted;
      const outcome = await setKept(listingId, target);
      if (outcome.ok) state.confirmed = target;
      else if (state.wanted === target) {
        state.wanted = state.confirmed;
        turn(state.confirmed);
        refused(outcome.error);
      }
    }
  } finally {
    syncs.delete(listingId);
  }
}

/**
 * Keeps one shop's copy on the reader's shelf (story 06-06), on that copy's page. `initialKept`
 * comes from the server, so the first paint is right, and a new `listingId`/`initialKept` from it
 * resets the heart. A tap turns it at once, then asks the
 * API, one request at a time for the copy (`sync`); refused, it turns back with an error toast.
 * Signed out (or the session gone meanwhile), it opens the sign-in modal with `next` back to
 * this same page; nothing is kept until the reader taps again. Every heart of the same copy on
 * the page follows the one tapped (the book page has one per width).
 */
export function KeepHeart({
  listingId,
  initialKept,
  signedIn,
  className,
}: {
  listingId: string;
  initialKept: boolean;
  signedIn: boolean;
  className?: string;
}) {
  const t = useTranslations("shelf");
  const { openModal, hrefWithoutModal } = useOverlays();
  const [kept, setKeptState] = useState(initialKept);
  // The server's word wins whenever it changes: Next keeps this state across a soft navigation
  // to another copy (`?listing=…`) and a `router.refresh()` (session renewed, signed in), so the
  // first `useState` alone would show the previous copy's or the signed-out state. While a sync
  // for that copy is on its way, the reader's last tap is kept instead (the API will hold it).
  const [shown, setShown] = useState({ listingId, initialKept });
  if (shown.listingId !== listingId || shown.initialKept !== initialKept) {
    setShown({ listingId, initialKept });
    setKeptState(syncs.get(listingId)?.wanted ?? initialKept);
  }
  const signIn = () => openModal("login", { next: hrefWithoutModal() });

  useEffect(() => {
    const follow = (event: Event) => {
      const { detail } = event as CustomEvent<KeptChange>;
      if (detail.listingId === listingId) setKeptState(detail.kept);
    };
    window.addEventListener(KEPT_EVENT, follow);
    return () => window.removeEventListener(KEPT_EVENT, follow);
  }, [listingId]);

  /** Turns this heart and tells the copy's other hearts on the page. */
  function turn(value: boolean) {
    setKeptState(value);
    window.dispatchEvent(new CustomEvent<KeptChange>(KEPT_EVENT, { detail: { listingId, kept: value } }));
  }

  function refused(error: ShelfError) {
    if (error === "signedOut") signIn();
    else toast.error(t(`errors.${error}`));
  }

  function toggle() {
    if (!signedIn) {
      signIn();
      return;
    }
    const wanted = !kept;
    turn(wanted);
    const running = syncs.get(listingId);
    if (running) {
      running.wanted = wanted;
      return;
    }
    const started = { confirmed: kept, wanted };
    syncs.set(listingId, started);
    void sync(listingId, started, turn, refused);
  }

  return (
    <HeartButton
      filled={kept}
      pressed={kept}
      label={t("keep")}
      onClick={toggle}
      className={cn("relative", className)}
    />
  );
}
