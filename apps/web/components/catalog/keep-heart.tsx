"use client";

import { HeartIcon } from "@binah/ui/components/nav-icons";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { type Ref, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useOverlays } from "@/lib/overlays";
import { setKept } from "@/lib/shelf";

/**
 * The heart of boards Livre and Favoris (`.fav`): a round glass button, filled in the accent
 * when the copy is kept. 44 px on a phone; the board's 34 px on desktop, with its touch area
 * kept at 44 px around it. `pressed`: a toggle (`aria-pressed`, the book page); without it, a
 * plain action (the shelf's « Retirer « … » de mon étagère »). `label` says what a tap does.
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
 * Keeps one shop's copy on the reader's shelf (story 06-06), on that copy's page. `initialKept`
 * comes from the server, so the first paint is right. A tap turns it at once, then asks the
 * API; refused, it turns back with an error toast. Signed out (or the session gone meanwhile),
 * it opens the sign-in modal with `next` back to this same page; nothing is kept until the
 * reader taps again. Every heart of the same copy on the page follows the one tapped (the
 * book page has one per width).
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
  /** Only the latest tap may turn the heart back: an older answer arriving late is ignored. */
  const latest = useRef(0);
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

  async function toggle() {
    if (!signedIn) {
      signIn();
      return;
    }
    const wanted = !kept;
    const tap = ++latest.current;
    turn(wanted);
    const outcome = await setKept(listingId, wanted);
    if (outcome.ok || tap !== latest.current) return;
    turn(!wanted);
    if (outcome.error === "signedOut") signIn();
    else toast.error(t(`errors.${outcome.error}`));
  }

  return (
    <HeartButton
      filled={kept}
      pressed={kept}
      label={kept ? t("remove") : t("keep")}
      onClick={toggle}
      className={cn("relative", className)}
    />
  );
}
