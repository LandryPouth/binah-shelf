"use client";

import { Button } from "@binah/ui/components/button";
import { HeartIcon } from "@binah/ui/components/nav-icons";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { type Ref, useEffect, useRef } from "react";
import { toast } from "sonner";
import { useOverlays } from "@/lib/overlays";
import type { ShelfError } from "@/lib/shelf";
import { forgetSettled, useKept, want } from "@/lib/shelf-sync";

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
    <Button
      variant="bare"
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
    </Button>
  );
}

/**
 * Keeps one shop's copy on the reader's shelf (story 06-06), on that copy's page. `initialKept`
 * comes from the server, so the first paint is right. What it shows comes from the copy's sync
 * (`lib/shelf-sync.ts`), read through the `listingId` it has now: Next keeps this component
 * across a soft navigation to another copy (`?listing=…`) and a `router.refresh()`, and the
 * page's two hearts (one per width) must agree. A tap turns it at once, then asks the API; a
 * refusal turns it back with an error toast. Signed out (or the session gone meanwhile), it
 * opens the sign-in modal with `next` back to the page on screen when the answer comes;
 * nothing is kept until the reader taps again. Once the API holds a new state, the router's
 * cache is refreshed so Back and Forward do not bring an older heart back.
 */
export function KeepHeart({
  listingId,
  initialKept,
  userId,
  label,
  className,
}: {
  listingId: string;
  initialKept: boolean;
  /** Its name when a page has several (story 04-09: « Garder l’exemplaire de Feuillets, Bon état, 3 800 F »); « Garder sur mon étagère » by default. */
  label?: string;
  /** The session user, as the server read it for this page; `null` signed out. */
  userId: string | null;
  className?: string;
}) {
  const t = useTranslations("shelf");
  const router = useRouter();
  const { openModal, hrefWithoutModal } = useOverlays();
  const kept = useKept(userId, listingId, initialKept);
  const signIn = () => openModal("login", { next: hrefWithoutModal() });

  useEffect(() => forgetSettled(userId, (id) => (id === listingId ? initialKept : undefined)), [userId, listingId, initialKept]);

  // What a refusal does, as of the latest render (the page on screen then); `null` once unmounted.
  const onRefused = useRef<((error: ShelfError) => void) | null>(null);
  useEffect(() => {
    onRefused.current = (error) => {
      if (error === "signedOut") signIn();
      else toast.error(t(`errors.${error}`));
    };
    return () => {
      onRefused.current = null;
    };
  });

  function toggle() {
    if (userId === null) {
      signIn();
      return;
    }
    want(userId, listingId, !kept, initialKept, {
      // Gone from the page meanwhile: a toast only, never a modal over another page.
      refused: (error) => (onRefused.current ?? ((e: ShelfError) => toast.error(t(`errors.${e}`))))(error),
      changed: () => router.refresh(),
    });
  }

  return (
    <HeartButton
      filled={kept}
      pressed={kept}
      label={label ?? t("keep")}
      onClick={toggle}
      className={cn("relative", className)}
    />
  );
}
