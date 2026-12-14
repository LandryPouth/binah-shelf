"use client";

import { formatCameroonPhone, normalizeCameroonPhone, PHONE_CODE_RULES } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/fields";
import {
  type CallbackOutcome,
  checkCode,
  DELIVERY_POLL,
  deliveryOfCurrentCode,
  type RequestError,
  requestCallback,
  requestCode,
} from "@/lib/phone-verification";
import { CodeBoxes } from "./code-boxes";

type Stage =
  | { kind: "number" }
  | { kind: "code"; phoneMasked: string; expiresAt: number; resendAfter: number }
  | { kind: "dead" }
  | { kind: "noWhatsApp" }
  | { kind: "undelivered" }
  | { kind: "verified"; phoneMasked: string };

/** `m:ss` of a number of seconds (« 0:42 »). */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const secondsUntil = (at: number | null) => (at === null ? 0 : Math.max(0, Math.ceil((at - Date.now()) / 1000)));

/** Seconds left until `at` (epoch ms), read at each render; re-rendered every second while positive. */
function useSecondsUntil(at: number | null): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (at === null) return;
    const timer = setInterval(() => {
      setTick((n) => n + 1);
      if (secondsUntil(at) === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [at]);
  return secondsUntil(at);
}

const chip =
  "inline-flex h-11 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-medium text-ink-2 shadow-line-strong transition-colors hover:bg-surface disabled:cursor-default disabled:text-muted disabled:hover:bg-transparent";
const heading = "font-serif text-[34px] leading-none font-normal text-ink desktop:text-[40px]";
const eyebrow = "font-mono text-[12px] tracking-[0.08em] text-muted uppercase";

function WhatsAppIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d="M4 20l1.3-3.9A8.5 8.5 0 1 1 8 19z" />
      <path d="M9.2 8.6c.2-.5.6-.6.9-.6l.6 1.4-.6.8c.4 1 1.2 1.8 2.2 2.2l.8-.6 1.4.6c0 .4-.2.8-.6 1-1.9.6-4.8-2.1-4.7-4.8z" />
    </svg>
  );
}

/**
 * The shop's number verified by a WhatsApp code (story 03-02, boards Code-whatsapp,
 * Code-whatsapp-mobile, Code-whatsapp-etats-mobile): the number, then six boxes checked at the
 * 6th digit, « Renvoyer » after a countdown, and the failure states (wrong code, dead code, no
 * WhatsApp). `onVerified` gets the verified E.164 number, or null when it is changed.
 * `initialVerified`: the number the account verified within 30 days (`GET /v1/phone-verifications`),
 * shown verified after a reload without spending a code. `disabled`: the email is not confirmed
 * yet, so no code can leave (the API says 403). Story 03-06: after a send, the step asks
 * WhatsApp's delivery status every 3 s for 60 s: delivered shows a quiet line under the boxes,
 * a failure the « pas de WhatsApp » or « pas pu remettre » state. Story 03-03 mounts it in its stepper.
 * `purpose`: « reader » when a reader confirms the number Binah Shelf writes to (story 11-03,
 * « Ce qu'on vous envoie »), which only changes the number's eyebrow and lead.
 */
export function PhoneCodeStep({
  onVerified,
  initialVerified = null,
  disabled = false,
  purpose = "shop",
}: {
  onVerified: (phoneE164: string | null) => void;
  initialVerified?: { phone: string; phoneMasked: string } | null;
  disabled?: boolean;
  purpose?: "shop" | "reader";
}) {
  const t = useTranslations("phoneCode");
  const router = useRouter();
  const id = useId();
  const [stage, setStage] = useState<Stage>(
    initialVerified ? { kind: "verified", phoneMasked: initialVerified.phoneMasked } : { kind: "number" },
  );
  const [phone, setPhone] = useState(initialVerified?.phone ?? "");
  const [phoneError, setPhoneError] = useState<RequestError>();
  const [code, setCode] = useState("");
  const [wrong, setWrong] = useState<number>();
  // The boxes still hold the refused code (red until the next digit).
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [limitNote, setLimitNote] = useState<string>();
  const [callback, setCallback] = useState<"idle" | "sending" | CallbackOutcome>("idle");
  // Story 03-06: each send starts a minute of asking WhatsApp's delivery status of that send.
  const [watched, setWatched] = useState<{ id: string } | null>(null);
  const [delivered, setDelivered] = useState(false);
  const phoneInput = useRef<HTMLInputElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  const resendIn = useSecondsUntil(stage.kind === "code" ? stage.resendAfter : null);
  const expiresIn = useSecondsUntil(stage.kind === "code" ? stage.expiresAt : null);
  // A code that died of age on screen is the dead state.
  const view: Stage = stage.kind === "code" && expiresIn === 0 ? { kind: "dead" } : stage;

  // Story 03-06: after each send, while its code is on screen, ask what WhatsApp said of that
  // send every 3 s for 60 s: one question at a time (the next is planned once the last is
  // answered), stopped at the first answer that is not « pending », the one in flight aborted
  // when the step stops asking.
  const watching = stage.kind === "code";
  useEffect(() => {
    if (!watched || !watching) return;
    const until = Date.now() + DELIVERY_POLL.forMs;
    const abort = new AbortController();
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      if (stopped || Date.now() > until) return;
      const delivery = await deliveryOfCurrentCode(watched.id, abort.signal);
      if (stopped) return;
      if (delivery === "pending") {
        timer = setTimeout(ask, DELIVERY_POLL.everyMs);
        return;
      }
      stopped = true;
      if (delivery === "delivered") return setDelivered(true);
      setCallback("idle");
      setStage({ kind: delivery });
    };
    timer = setTimeout(ask, DELIVERY_POLL.everyMs);
    return () => {
      stopped = true;
      abort.abort();
      clearTimeout(timer);
    };
  }, [watched, watching]);

  // Focus follows the step once the seller acts (never on the page's first render).
  const shownKind = useRef(stage.kind);
  useEffect(() => {
    if (shownKind.current === stage.kind) return;
    shownKind.current = stage.kind;
    if (stage.kind === "code") codeInput.current?.focus();
    if (stage.kind === "number") phoneInput.current?.focus();
  }, [stage.kind]);

  /** Sends a code to the typed number; returns whether one left. */
  async function send(): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    const outcome = await requestCode(phone);
    setBusy(false);
    if (outcome.ok) {
      setCode("");
      setWrong(undefined);
      setRefused(false);
      setLimitNote(undefined);
      setPhoneError(undefined);
      setDelivered(false);
      setWatched({ id: outcome.id });
      setStage({
        kind: "code",
        phoneMasked: outcome.phoneMasked,
        expiresAt: Date.parse(outcome.expiresAt),
        resendAfter: Date.parse(outcome.resendAfter),
      });
      return true;
    }
    switch (outcome.error) {
      case "signedOut":
        router.refresh();
        break;
      case "notOnWhatsApp":
        setCallback("idle");
        setStage({ kind: "noWhatsApp" });
        break;
      case "providerDown":
        toast.error(t("errors.providerDown"));
        break;
      case "tooManyCodes":
      case "numberTooManyCodes":
        setLimitNote(t(`errors.${outcome.error}`, { minutes: Math.max(1, Math.ceil((outcome.retryAfter ?? 3600) / 60)) }));
        break;
      case "resendTooSoon":
        setLimitNote(t("errors.resendTooSoon", { seconds: outcome.retryAfter ?? PHONE_CODE_RULES.resendAfterSeconds }));
        break;
      default:
        setPhoneError(outcome.error);
        if (stage.kind !== "number") setStage({ kind: "number" });
    }
    return false;
  }

  async function onNumber(event: { preventDefault(): void }) {
    event.preventDefault();
    if (!normalizeCameroonPhone(phone)) {
      setPhoneError("phoneInvalid");
      phoneInput.current?.focus();
      return;
    }
    await send();
  }

  async function check(digits: string) {
    if (busy) return;
    setBusy(true);
    const outcome = await checkCode(digits);
    setBusy(false);
    if (outcome.ok) {
      setStage({ kind: "verified", phoneMasked: outcome.phoneMasked });
      onVerified(normalizeCameroonPhone(phone));
      return;
    }
    if (outcome.error === "wrong") {
      if (outcome.attemptsLeft === 0) setStage({ kind: "dead" });
      else {
        setWrong(outcome.attemptsLeft);
        setRefused(true);
      }
      return;
    }
    if (outcome.error === "dead") setStage({ kind: "dead" });
    else if (outcome.error === "signedOut") router.refresh();
    else toast.error(outcome.error === "rateLimited" ? t("errors.rateLimited") : t("errors.failed"));
  }

  function changeNumber() {
    onVerified(null);
    setCode("");
    setWrong(undefined);
    setRefused(false);
    setLimitNote(undefined);
    setPhoneError(undefined);
    setStage({ kind: "number" });
  }

  async function askCallback() {
    if (callback === "sending") return;
    setCallback("sending");
    const outcome = await requestCallback(phone);
    if (!outcome.ok && outcome.error === "signedOut") router.refresh();
    setCallback(outcome);
  }

  const phoneErrorId = `${id}-phone-error`;
  const messageId = `${id}-code-message`;
  const formatted = formatCameroonPhone(normalizeCameroonPhone(phone) ?? phone);

  if (view.kind === "verified")
    return (
      <section aria-labelledby={`${id}-title`} className="flex flex-col gap-2">
        <p className={eyebrow}>{t("verified.eyebrow")}</p>
        <h2 id={`${id}-title`} className="text-[17px] font-medium text-ink">
          {t("verified.title")}
        </h2>
        <p className="text-[14.5px] text-ink-2">
          {t.rich("verified.description", {
            number: () => <b className="font-mono font-medium whitespace-nowrap">{view.phoneMasked}</b>,
          })}
        </p>
        <div>
          <Button variant="bare" type="button" className={chip} onClick={changeNumber}>
            {t("changeNumber")}
          </Button>
        </div>
      </section>
    );

  if (view.kind === "number")
    return (
      <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <p className={eyebrow}>{purpose === "reader" ? t("number.readerEyebrow") : t("number.eyebrow")}</p>
          <h2 id={`${id}-title`} className="text-[17px] font-medium text-ink">
            {t("number.title")}
          </h2>
          <p className="text-[14px] text-ink-2">{purpose === "reader" ? t("number.readerLead") : t("number.lead")}</p>
          {disabled && <p className="text-[14px] text-ink">{t("number.emailFirst")}</p>}
        </div>
        <div className="flex flex-col gap-3 desktop:flex-row desktop:items-end">
          <div className="desktop:w-[300px]">
            <TextField
              ref={phoneInput}
              id={`${id}-phone`}
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              label={t("number.label")}
              placeholder="6 99 12 40 21"
              maxLength={32}
              value={phone}
              onChange={(event) => {
                setPhone(event.target.value);
                if (phoneError) setPhoneError(undefined);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") void onNumber(event);
              }}
              invalid={Boolean(phoneError)}
              describedBy={phoneErrorId}
              disabled={disabled}
            />
          </div>
          <Button
            type="button"
            variant="ink"
            className="h-12 px-5 text-[14.5px]"
            disabled={busy || disabled}
            aria-busy={busy || undefined}
            onClick={onNumber}
          >
            {t("number.send")}
          </Button>
        </div>
        {phoneError && (
          <p id={phoneErrorId} role="alert" className="text-[13px] text-danger">
            {t(`errors.${phoneError}`)}
          </p>
        )}
        {limitNote && (
          <p aria-live="polite" className="text-[13.5px] text-muted">
            {limitNote}
          </p>
        )}
      </section>
    );

  /** « Être rappelé par l'équipe », then what the team will do, or why not. */
  const callbackBlock = (
    <>
      {typeof callback === "object" && callback.ok ? (
        <p aria-live="polite" className="text-[14px] text-ink">
          {callback.replaced ? t("noWhatsApp.callbackReplaced") : t("noWhatsApp.callbackSent")}
        </p>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="h-12 border-line-strong text-[14.5px]"
          disabled={callback === "sending"}
          aria-busy={callback === "sending" || undefined}
          onClick={askCallback}
        >
          {t("noWhatsApp.callback")}
        </Button>
      )}
      {typeof callback === "object" && !callback.ok && callback.error !== "signedOut" && (
        <p role="alert" className="text-[13px] text-danger">
          {t(`errors.${callback.error}`)}
        </p>
      )}
    </>
  );

  if (view.kind === "undelivered")
    return (
      <section aria-labelledby={`${id}-title`} className="flex max-w-[460px] flex-col gap-3">
        <p className={eyebrow}>{t("undelivered.eyebrow")}</p>
        <h2 id={`${id}-title`} className={heading}>
          {t("undelivered.title")}
        </h2>
        <p className="text-[15px] text-ink-2">
          {t.rich("undelivered.description", {
            number: () => <b className="font-mono font-medium whitespace-nowrap">{formatted}</b>,
          })}
        </p>
        <div className="mt-3 grid gap-2.5 desktop:max-w-[360px]">
          <Button type="button" variant="ink" className="h-12 text-[14.5px]" disabled={busy} aria-busy={busy || undefined} onClick={send}>
            {t("undelivered.resend")}
          </Button>
          {callbackBlock}
        </div>
        {limitNote && (
          <p aria-live="polite" className="text-[13.5px] text-muted">
            {limitNote}
          </p>
        )}
      </section>
    );

  if (view.kind === "noWhatsApp")
    return (
      <section aria-labelledby={`${id}-title`} className="flex max-w-[460px] flex-col gap-3">
        <p className={eyebrow}>{t("noWhatsApp.eyebrow")}</p>
        <h2 id={`${id}-title`} className={heading}>
          {t("noWhatsApp.title")}
        </h2>
        <p className="text-[15px] text-ink-2">
          {t.rich("noWhatsApp.description", {
            number: () => <b className="font-mono font-medium whitespace-nowrap">{formatted}</b>,
          })}
        </p>
        <div className="mt-3 grid gap-2.5 desktop:max-w-[360px]">
          <Button type="button" variant="ink" className="h-12 text-[14.5px]" onClick={changeNumber}>
            {t("noWhatsApp.otherNumber")}
          </Button>
          {callbackBlock}
        </div>
      </section>
    );

  if (view.kind === "dead")
    return (
      <section aria-labelledby={`${id}-title`} className="flex max-w-[460px] flex-col gap-3">
        <p className={eyebrow}>{t("dead.eyebrow")}</p>
        <h2 id={`${id}-title`} className={heading}>
          {t("dead.title")}
        </h2>
        <p className="text-[15px] text-ink-2">{t("dead.description")}</p>
        <CodeBoxes id={`${id}-code`} label={t("code.label")} value="" onChange={() => {}} onComplete={() => {}} disabled />
        <div className="mt-3 grid gap-2.5 desktop:max-w-[360px]">
          <Button type="button" variant="ink" className="h-12 text-[14.5px]" disabled={busy} aria-busy={busy || undefined} onClick={send}>
            {t("dead.newCode")}
          </Button>
          <Button type="button" variant="outline" className="h-12 border-line-strong text-[14.5px]" onClick={changeNumber}>
            {t("changeNumber")}
          </Button>
        </div>
        <p aria-live="polite" className="text-[13.5px] text-muted">
          {limitNote ?? t("dead.limit")}
        </p>
      </section>
    );

  return (
    <section aria-labelledby={`${id}-title`} className="flex max-w-[500px] flex-col gap-3">
      <p className={eyebrow}>{wrong === undefined ? t("code.eyebrow") : t("code.eyebrowWrong")}</p>
      <h2 id={`${id}-title`} className={heading}>
        {t("code.title")}
      </h2>
      <p className="text-[15px] text-ink-2">
        {t.rich("code.sentTo", {
          number: () => <b className="font-mono font-medium whitespace-nowrap">{view.phoneMasked}</b>,
        })}{" "}
        <Button variant="bare" type="button" className="text-accent underline-offset-4 hover:underline" onClick={changeNumber}>
          {t("code.wrongNumber")}
        </Button>
      </p>
      <div className="mt-1 flex items-start gap-3 rounded-tile bg-ok-soft px-4 py-3.5 text-[14px] text-ink-2">
        <span className="mt-0.5 text-ok">
          <WhatsAppIcon />
        </span>
        <span>
          <b className="block font-medium text-ink">{t("code.openWhatsApp")}</b>
          {t("code.openWhatsAppHint")}
        </span>
      </div>
      <div className="mt-2">
        <CodeBoxes
          ref={codeInput}
          id={`${id}-code`}
          label={t("code.label")}
          value={code}
          onChange={(digits) => {
            setCode(digits);
            setRefused(false);
          }}
          onComplete={check}
          invalid={refused}
          disabled={busy}
          describedBy={messageId}
        />
      </div>
      {wrong === undefined ? (
        <p id={messageId} aria-live="polite" className="text-[13.5px] text-muted">
          <span className="desktop:hidden">{t("code.valid")}</span>
          <span className="hidden desktop:inline">{t("code.validEnter")}</span>
        </p>
      ) : (
        <div id={messageId} className="flex flex-col gap-1">
          <p role="alert" className="text-[13.5px] text-danger">
            {t("code.wrong", { count: wrong })}
          </p>
          {refused && <p className="text-[13.5px] text-muted">{t("code.wrongHint")}</p>}
        </div>
      )}
      {delivered && (
        <p aria-live="polite" className="text-[13.5px] text-ok">
          {t("code.delivered")}
        </p>
      )}
      <p className="mt-3 text-[14px] text-muted">{t("code.notReceived")}</p>
      <div className="flex flex-wrap gap-2.5">
        <Button variant="bare" type="button" className={chip} disabled={busy || resendIn > 0} aria-disabled={resendIn > 0 || undefined} onClick={send}>
          {t("code.resend")}
          {resendIn > 0 && <span className="font-mono"> · {clock(resendIn)}</span>}
        </Button>
        <Button variant="bare" type="button" className={chip} onClick={changeNumber}>
          {t("changeNumber")}
        </Button>
      </div>
      {limitNote && (
        <p aria-live="polite" className="text-[13.5px] text-muted">
          {limitNote}
        </p>
      )}
    </section>
  );
}
