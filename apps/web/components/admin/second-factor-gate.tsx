"use client";

import { Button } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/fields";
import { CodeBoxes } from "@/components/onboarding/code-boxes";
import {
  confirmSetup,
  FEW_RECOVERY_CODES,
  type SecondFactorError,
  startSetup,
  verifySecondFactor,
} from "@/lib/second-factor";
import { QrCode } from "./qr-code";

type Stage =
  | { kind: "code" }
  | { kind: "recovery" }
  | { kind: "setup"; secret: string; otpauthUri: string }
  | { kind: "setupFailed" }
  | { kind: "codes"; recoveryCodes: string[] }
  | { kind: "left"; count: number };

const heading = "font-serif text-[34px] leading-[1.08] font-normal text-ink desktop:text-[44px]";
const eyebrow = "font-mono text-[12px] tracking-[0.08em] text-muted uppercase";
const action = "h-12 px-5 text-[14.5px]";

/**
 * The guichet's second factor (story 10-07), inside the admin's frame before anything of the
 * guichet is read: « Code de votre application » (six boxes) or a recovery code; the first time,
 * the setup (QR code, the secret to type, the first code), then the 10 recovery codes shown once.
 * Every success refreshes the page: the layout asks the API again and opens the page asked.
 */
export function SecondFactorGate({ enrolled }: { enrolled: boolean }) {
  const t = useTranslations("secondFactor");
  const router = useRouter();
  const id = useId();
  const [stage, setStage] = useState<Stage | null>(enrolled ? { kind: "code" } : null);
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState("");
  const [error, setError] = useState<SecondFactorError>();
  const [busy, setBusy] = useState(false);
  const asked = useRef(false);
  const errorId = `${id}-error`;

  // The first time, one pending secret per visit (a second effect run in development is not a second secret).
  useEffect(() => {
    if (enrolled || asked.current) return;
    asked.current = true;
    void startSetup().then((outcome) => {
      if (outcome.ok) setStage({ kind: "setup", secret: outcome.secret, otpauthUri: outcome.otpauthUri });
      else if (outcome.error === "gone") router.refresh();
      else setStage({ kind: "setupFailed" });
    });
  }, [enrolled, router]);

  function refused(failure: SecondFactorError) {
    if (failure === "gone") return router.refresh();
    setError(failure);
  }

  async function submitCode(digits: string) {
    if (busy || !stage) return;
    setBusy(true);
    setError(undefined);
    if (stage.kind === "setup") {
      const outcome = await confirmSetup(digits);
      setBusy(false);
      if (outcome.ok) setStage({ kind: "codes", recoveryCodes: outcome.recoveryCodes });
      else refused(outcome.error);
      return;
    }
    const outcome = await verifySecondFactor({ code: digits });
    if (outcome.ok) return router.refresh();
    setBusy(false);
    refused(outcome.error);
  }

  async function submitRecovery(event: { preventDefault(): void }) {
    event.preventDefault();
    if (busy || !recovery.trim()) return;
    setBusy(true);
    setError(undefined);
    const outcome = await verifySecondFactor({ recoveryCode: recovery });
    setBusy(false);
    if (outcome.ok) {
      setRecovery("");
      setStage({ kind: "left", count: outcome.recoveryCodesLeft });
    } else refused(outcome.error);
  }

  function switchTo(kind: "code" | "recovery") {
    setError(undefined);
    setCode("");
    setRecovery("");
    setStage({ kind });
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("copied"));
    } catch {
      toast.error(t("copyFailed"));
    }
  }

  const errorLine = error ? (
    <p id={errorId} role="alert" className="mt-3 text-[14px] text-danger">
      {t(`errors.${error}`)}
    </p>
  ) : null;

  const codeBoxes = (
    <CodeBoxes
      id={`${id}-code`}
      label={t("code.label")}
      value={code}
      onChange={(value) => {
        setCode(value);
        if (error === "invalid") setError(undefined);
      }}
      onComplete={(digits) => void submitCode(digits)}
      invalid={error === "invalid"}
      disabled={busy || error === "rateLimited"}
      describedBy={error ? errorId : undefined}
    />
  );

  return (
    <section aria-labelledby={`${id}-title`} className="flex max-w-[640px] flex-col pb-10">
      <p className={eyebrow}>{t("eyebrow")}</p>
      {stage === null ? (
        <output className="mt-4 text-muted">{t("setup.loading")}</output>
      ) : stage.kind === "setupFailed" ? (
        <>
          <h1 id={`${id}-title`} tabIndex={-1} className={cn(heading, "mt-4")}>
            {t("setup.title")}
          </h1>
          <p role="alert" className="mt-4 text-danger">
            {t("errors.failed")}
          </p>
        </>
      ) : stage.kind === "code" ? (
        <>
          <h1 id={`${id}-title`} tabIndex={-1} className={cn(heading, "mt-4")}>
            {t("code.title")}
          </h1>
          <p className="mt-4 text-muted">{t("code.lead")}</p>
          <div className="mt-7">{codeBoxes}</div>
          {errorLine}
          <Button type="button" variant="link" className="mt-6 h-11 w-fit px-0 text-[14.5px]" onClick={() => switchTo("recovery")}>
            {t("code.useRecovery")}
          </Button>
        </>
      ) : stage.kind === "recovery" ? (
        <>
          <h1 id={`${id}-title`} tabIndex={-1} className={cn(heading, "mt-4")}>
            {t("recovery.title")}
          </h1>
          <p className="mt-4 text-muted">{t("recovery.lead")}</p>
          <form className="mt-7 flex flex-col gap-4" onSubmit={(event) => void submitRecovery(event)}>
            <TextField
              id={`${id}-recovery`}
              label={t("recovery.label")}
              value={recovery}
              onChange={(event) => setRecovery(event.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={32}
              invalid={error === "invalid"}
              describedBy={errorId}
              className="font-mono tracking-[0.08em] uppercase"
            />
            {errorLine}
            <Button type="submit" variant="ink" className={cn(action, "w-fit")} disabled={busy || error === "rateLimited"}>
              {t("recovery.submit")}
            </Button>
          </form>
          <Button type="button" variant="link" className="mt-4 h-11 w-fit px-0 text-[14.5px]" onClick={() => switchTo("code")}>
            {t("recovery.useApp")}
          </Button>
        </>
      ) : stage.kind === "setup" ? (
        <>
          <h1 id={`${id}-title`} tabIndex={-1} className={cn(heading, "mt-4")}>
            {t("setup.title")}
          </h1>
          <p className="mt-4 text-muted">{t("setup.lead")}</p>
          <div className="mt-7 flex flex-col gap-6 desktop:flex-row desktop:items-start">
            <QrCode value={stage.otpauthUri} label={t("setup.qr")} className="size-[220px] shrink-0 rounded-field shadow-line" />
            <div className="flex min-w-0 flex-col gap-2">
              <p className="text-[14px] text-ink-2">{t("setup.secretLabel")}</p>
              <code className="font-mono text-[15px] tracking-[0.06em] break-all text-ink">{stage.secret.replace(/(.{4})/g, "$1 ").trim()}</code>
              <Button type="button" variant="outline" className="mt-1 h-11 w-fit px-4" onClick={() => void copy(stage.secret)}>
                {t("copy")}
              </Button>
            </div>
          </div>
          <p className="mt-8 text-[15px] text-ink">{t("setup.confirm")}</p>
          <div className="mt-4">{codeBoxes}</div>
          {errorLine}
        </>
      ) : stage.kind === "codes" ? (
        <>
          <h1 id={`${id}-title`} tabIndex={-1} className={cn(heading, "mt-4")}>
            {t("codes.title")}
          </h1>
          <p className="mt-4 text-muted">{t("codes.lead")}</p>
          <ol aria-label={t("codes.list")} className="mt-7 grid grid-cols-2 gap-x-8 gap-y-2 font-mono text-[16px] tracking-[0.06em] text-ink">
            {stage.recoveryCodes.map((recoveryCode) => (
              <li key={recoveryCode}>{recoveryCode}</li>
            ))}
          </ol>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button type="button" variant="outline" className={action} onClick={() => void copy(stage.recoveryCodes.join("\n"))}>
              {t("copy")}
            </Button>
            <Button type="button" variant="ink" className={action} onClick={() => router.refresh()}>
              {t("codes.done")}
            </Button>
          </div>
        </>
      ) : (
        <>
          <h1 id={`${id}-title`} tabIndex={-1} className={cn(heading, "mt-4")}>
            {t("left.title", { count: stage.count })}
          </h1>
          <p className={cn("mt-4", stage.count < FEW_RECOVERY_CODES ? "text-danger" : "text-muted")}>
            {stage.count < FEW_RECOVERY_CODES ? t("left.few") : t("left.lead")}
          </p>
          <Button type="button" variant="ink" className={cn(action, "mt-8 w-fit")} onClick={() => router.refresh()}>
            {t("left.continue")}
          </Button>
        </>
      )}
    </section>
  );
}
