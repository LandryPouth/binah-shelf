"use client";

import { Overlay } from "@binah/ui/components/overlay";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { modalHref, useOverlays } from "@/lib/overlays";
import { safeNext } from "@/lib/safe-next";
import { AuthForm } from "./auth-form";

/**
 * Sign in and sign up without leaving the page (`?modal=login|signup`, optional
 * `&next=/path`): a centred dialog on desktop, a bottom drawer on mobile. Once signed
 * in, the reader goes to `next` (a path of this site) or stays where they were, and
 * the server-rendered bar shows their avatar. A reader already signed in never sees
 * it: an old link with `?modal=login` sends them on, as after a sign-in.
 */
export function AuthModal({ signedIn }: { signedIn: boolean }) {
  const t = useTranslations("auth");
  const shell = useTranslations("shell");
  const router = useRouter();
  const { modal, params, pathname, closeModal, hrefWithoutModal } = useOverlays();
  const kind = modal === "login" || modal === "signup" ? modal : null;
  const rawNext = params.get("next");
  const next = rawNext ? safeNext(rawNext) : null;

  function goOn() {
    router.replace(next && next !== pathname ? next : hrefWithoutModal(), { scroll: false });
  }
  function onSuccess() {
    goOn();
    router.refresh();
  }

  const alreadyIn = signedIn && kind !== null;
  useEffect(() => {
    if (alreadyIn) goOn();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per address
  }, [alreadyIn, pathname, rawNext]);

  const login = kind !== "signup";
  return (
    <Overlay
      open={kind !== null && !signedIn}
      onOpenChange={(open) => {
        if (!open) closeModal();
      }}
      closeLabel={shell("close")}
      title={
        <>
          {login ? t("login.title") : t("signup.title")}{" "}
          <br />
          <em>{login ? t("login.titleEm") : t("signup.titleEm")}</em>
        </>
      }
    >
      {kind ? (
        <AuthForm
          key={kind}
          kind={kind}
          onSuccess={onSuccess}
          swapHref={modalHref(pathname, params.toString(), login ? "signup" : "login")}
        />
      ) : null}
    </Overlay>
  );
}
