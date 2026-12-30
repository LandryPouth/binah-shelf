"use client";

import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { useTranslations } from "next-intl";
import { type ReactNode, useId, useState } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { localeMemory } from "@/lib/locale-client";
import { routes } from "@/lib/navigation";
import { fetchWithSession, signOut } from "@/lib/session-client";
import { TermsCheckbox } from "./terms-checkbox";

/** The pages that are the account's own: without acceptance, the API answers them nothing. */
const PRIVATE_PAGES = [
  routes.account,
  routes.cart,
  routes.checkout,
  routes.orders,
  routes.shelf,
  routes.requests,
  routes.seller,
  routes.admin,
  routes.sellOnboarding,
];

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/**
 * The acceptance step (story 13-03), around every page: a signed-in account that has not accepted
 * the current terms (a first Google or Facebook sign-in, an older version) gets a blocking overlay,
 * a dialog on a computer and a full-height drawer on a phone. On the account's own pages the page
 * is not shown at all and nothing closes the step but accepting or signing out; a public page stays
 * readable. The API is the guard (403 `TERMS_NOT_ACCEPTED`); this is its screen.
 */
export function TermsGate({ needsTerms, children }: { needsTerms: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const [reading, setReading] = useState(false);
  if (reading && !needsTerms) setReading(false);
  const own = PRIVATE_PAGES.some((base) => under(pathname, base));
  // The texts themselves are never covered: they are what is being accepted.
  const asked = needsTerms && !under(pathname, "/legal");
  return (
    <>
      {asked && own ? <main id="contenu" className="min-h-svh" /> : children}
      <AcceptStep due={needsTerms} open={asked && (own || !reading)} onReadOn={own ? undefined : () => setReading(true)} />
    </>
  );
}

type Failure = "required" | "failed" | "signOutFailed";

function AcceptStep({ due, open, onReadOn }: { due: boolean; open: boolean; onReadOn?: () => void }) {
  const t = useTranslations("terms");
  const router = useRouter();
  const id = useId();
  const [accepted, setAccepted] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [pending, setPending] = useState(false);
  // Once accepted (or signed out), the next account asked starts from an empty step.
  if (!due && (accepted || failure || pending)) {
    setAccepted(false);
    setFailure(null);
    setPending(false);
  }

  async function accept() {
    if (pending) return;
    if (!accepted) return setFailure("required");
    setPending(true);
    setFailure(null);
    const saved = await fetchWithSession("/api/v1/me/terms", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ acceptTerms: true }),
    }).then(
      (response) => response.ok,
      () => false,
    );
    if (!saved) {
      setPending(false);
      return setFailure("failed");
    }
    // The page comes back with the account accepted, and the step closes.
    router.refresh();
  }

  async function leave() {
    if (!(await signOut())) return setFailure("signOutFailed");
    localeMemory.forget();
    router.replace(routes.home);
    router.refresh();
  }

  return (
    <Overlay
      open={open}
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
          <Button className="h-11" disabled={pending} aria-busy={pending || undefined} onClick={accept}>
            {pending ? t("pending") : t("submit")}
          </Button>
        </>
      }
    >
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
          {/* check-messages-ignore: "failed" and "signOutFailed", both keys of `terms` */}
          {t(failure)}
        </p>
      ) : null}
    </Overlay>
  );
}
