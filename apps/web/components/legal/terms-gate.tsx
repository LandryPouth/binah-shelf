"use client";

import { TERMS_VERSION } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { usePathname, useRouter } from "@/i18n/navigation";
import { localeMemory } from "@/lib/locale-client";
import { routes } from "@/lib/navigation";
import { fetchWithSession, onTermsRefused, signOut } from "@/lib/session-client";
import type { SocialProvider } from "@/lib/social";
import { TermsCheckbox } from "./terms-checkbox";

// Loaded only when asked: its forms have no place in every page's first load.
const loadForms = () => import("@/components/account/my-account/account-forms");
const DeleteOverlay = dynamic(() => loadForms().then((forms) => forms.DeleteOverlay), { ssr: false });

/** The pages that are the account's own: without acceptance, the API answers them nothing. */
const PRIVATE_PAGES = [
  routes.account,
  routes.cart,
  routes.checkout,
  routes.orders,
  routes.shelf,
  routes.seller,
  routes.admin,
  routes.sellOnboarding,
];

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/**
 * The acceptance step (story 13-03), around every page: a signed-in account that has not accepted
 * the current terms (a first Google or Facebook sign-in, an older version) gets a blocking overlay,
 * a dialog on a computer and a full-height drawer on a phone. On the account's own pages the page
 * is not shown at all and nothing closes the step but accepting, signing out or deleting the
 * account; a public page stays readable. The API is the guard (403 `TERMS_NOT_ACCEPTED`); this is
 * its screen.
 *
 * A call refused since the page was read (`fetchWithSession`) opens the step over the page as it
 * is, so what was typed stays; accepted, the call is sent again.
 */
export function TermsGate({ needsTerms, children }: { needsTerms: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const [reading, setReading] = useState(false);
  const [refused, setRefused] = useState(false);
  // Accepted on screen: the step goes at once, whatever the page read again says.
  const [done, setDone] = useState(false);
  const waiting = useRef<((accepted: boolean) => void)[]>([]);
  const path = useRef(pathname);
  useEffect(() => {
    path.current = pathname;
  }, [pathname]);
  useEffect(
    () =>
      onTermsRefused(() => {
        // The texts are never covered: they are what is being accepted.
        if (under(path.current, "/legal")) return Promise.resolve(false);
        setReading(false);
        setRefused(true);
        return new Promise<boolean>((resolve) => waiting.current.push(resolve));
      }),
    [],
  );

  function settle(accepted: boolean) {
    for (const resolve of waiting.current.splice(0)) resolve(accepted);
    setRefused(false);
  }

  if (done && !needsTerms) setDone(false);
  const due = (needsTerms && !done) || refused;
  if (reading && !due) setReading(false);
  const own = PRIVATE_PAGES.some((base) => under(pathname, base));
  const asked = due && !under(pathname, "/legal");
  return (
    <>
      {asked && own && !refused ? <main id="contenu" className="min-h-svh" /> : children}
      <AcceptStep
        due={due}
        open={asked && (own || !reading)}
        onReadOn={
          own
            ? undefined
            : () => {
                settle(false);
                setReading(true);
              }
        }
        onAccepted={() => {
          setDone(true);
          settle(true);
        }}
        onLeft={() => {
          // The session is gone, and what was waiting for it with it: never sent again.
          waiting.current = [];
          setRefused(false);
        }}
      />
    </>
  );
}

type Failure = "required" | "changed" | "failed" | "signOutFailed" | "deleteFailed";
type Proof = { hasPassword: boolean; providers: SocialProvider[] };
type StepProps = { due: boolean; open: boolean; onReadOn?: () => void; onAccepted: () => void; onLeft: () => void };

function AcceptStep({ due, open, onReadOn, onAccepted, onLeft }: StepProps) {
  const t = useTranslations("terms");
  const account = useTranslations("myAccount.delete");
  const router = useRouter();
  const id = useId();
  const [accepted, setAccepted] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [pending, setPending] = useState(false);
  // « Supprimer mon compte »: how the account proves who it is, while its confirmation is open.
  const [deleting, setDeleting] = useState<Proof | null>(null);
  const [asking, setAsking] = useState(false);
  // Once accepted (or signed out), the next account asked starts from an empty step.
  if (!due && (accepted || failure || pending || deleting)) {
    setAccepted(false);
    setFailure(null);
    setPending(false);
    setDeleting(null);
  }

  async function accept() {
    if (pending) return;
    if (!accepted) return setFailure("required");
    setPending(true);
    setFailure(null);
    const response = await fetchWithSession("/api/v1/me/terms", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ acceptTerms: true, termsVersion: TERMS_VERSION }),
    }).catch(() => null);
    if (!response?.ok) {
      setPending(false);
      // 409: the terms changed since this page was loaded; only a reload shows the new ones.
      return setFailure(response?.status === 409 ? "changed" : "failed");
    }
    onAccepted();
    router.refresh();
  }

  function leftFor(message?: string) {
    onLeft();
    localeMemory.forget();
    if (message) toast.info(message);
    router.replace(routes.home);
    router.refresh();
  }

  async function leave() {
    if (!(await signOut())) return setFailure("signOutFailed");
    leftFor();
  }

  async function askDeletion() {
    if (asking) return;
    setAsking(true);
    setFailure(null);
    // The confirmation's code comes with the account, so the step only leaves once both are here
    // (on a slow network it would leave a blank screen behind).
    const [response, forms] = await Promise.all([
      fetchWithSession("/api/v1/me", { credentials: "same-origin", cache: "no-store" }).catch(() => null),
      loadForms().catch(() => null),
    ]);
    const me = response?.ok ? ((await response.json().catch(() => null)) as Partial<Proof> | null) : null;
    setAsking(false);
    if (!forms || typeof me?.hasPassword !== "boolean") return setFailure("deleteFailed");
    setDeleting({ hasPassword: me.hasPassword, providers: me.providers ?? [] });
  }

  return (
    <>
      <Overlay
        open={open && !deleting}
        onOpenChange={() => {}}
        dismissible={false}
        wide
        title={t("title")}
        description={t("lead")}
        className="data-[vaul-drawer-direction=bottom]:mt-0 data-[vaul-drawer-direction=bottom]:h-dvh data-[vaul-drawer-direction=bottom]:max-h-dvh data-[vaul-drawer-direction=bottom]:rounded-t-none"
        footer={
          <>
            {onReadOn ? (
              <Button variant="ghost" className="h-11" onClick={onReadOn}>
                {t("readOnly")}
              </Button>
            ) : null}
            <Button variant="outline" className="h-11" onClick={leave}>
              {t("signOut")}
            </Button>
            {failure === "changed" ? (
              <Button className="h-11" onClick={() => window.location.reload()}>
                {t("reload")}
              </Button>
            ) : (
              <Button className="h-11" disabled={pending} aria-busy={pending || undefined} onClick={accept}>
                {pending ? t("pending") : t("submit")}
              </Button>
            )}
          </>
        }
      >
        <p className="mb-3 text-[13px] text-muted-foreground">{t("blocked")}</p>
        <TermsCheckbox
          id={`${id}-accept`}
          checked={accepted}
          onCheckedChange={(state) => {
            setAccepted(state);
            setFailure(null);
          }}
          error={failure === "required" ? t("required") : undefined}
        />
        {failure && failure !== "required" ? (
          <p role="alert" className="mt-3 text-[13px] text-danger">
            {/* check-messages-ignore: "changed", "failed", "signOutFailed" and "deleteFailed", all keys of `terms` */}
            {t(failure)}
          </p>
        ) : null}
        <Button
          variant="bare"
          className="mt-4 h-11 text-[13px] underline underline-offset-2"
          disabled={asking}
          aria-busy={asking || undefined}
          onClick={askDeletion}
        >
          {account("label")}
        </Button>
      </Overlay>
      {deleting ? (
        <DeleteOverlay
          {...deleting}
          open={open}
          onOpenChange={(next) => {
            if (!next) setDeleting(null);
          }}
          onDone={() => leftFor(account("done"))}
        />
      ) : null}
    </>
  );
}
