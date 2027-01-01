"use client";

import type { OwnerPayoutNumber } from "@binah/openapi-client";
import { formatCameroonPhone } from "@binah/shared";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { Label } from "@binah/ui/components/label";
import { Textarea } from "@binah/ui/components/textarea";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { unbroken } from "@/lib/format";
import { decidePayoutNumber, PAYOUT_REASON_MAX, payoutReasonFits } from "@/lib/admin-payouts";
import { actionClass, KindAndWait, rowClass, type Wait } from "./desk-row";

/**
 * « Versement » (story 08-05): a shop's payout number the shop could not confirm alone. The shop,
 * its owner's account name and the one recorded at approval beside the holder's name read at the operator, why it waits, the whole
 * number (the admin calls it) and the one it would replace; « Confirmer » and « Refuser » each ask
 * the reason, journaled.
 */
export function PayoutRow({ item, wait }: { item: OwnerPayoutNumber; wait: Wait }) {
  const t = useTranslations("adminDesk.payouts");
  const router = useRouter();
  const [asking, setAsking] = useState<boolean | null>(null);
  const row = useRef<HTMLLIElement>(null);

  function leave() {
    setAsking(null);
    const next = row.current?.nextElementSibling?.querySelector<HTMLElement>("a, button") ?? document.getElementById("desk-title");
    router.refresh();
    next?.focus();
  }

  return (
    <li ref={row} className={rowClass} data-payout-row={item.id}>
      <KindAndWait kind={t("kind")} wait={wait} className="text-accent-strong" />
      <span className="min-w-0">
        <span className="block font-serif text-2xl leading-[1.1] break-words text-ink">{item.storeName}</span>
        <span className="mt-1 block text-[13.5px] break-words text-muted">{item.ownerName ? t("owner", { name: item.ownerName }) : t("ownerDeleted")}</span>
        <span className="mt-1 block text-[13.5px] break-words text-muted">{item.approvedName ? t("approved", { name: item.approvedName }) : t("approvedNone")}</span>
        {item.nameChanged && item.reason !== "NAME_CHANGED" ? <span className="mt-1 block text-[13.5px] text-ink">{t("nameChanged")}</span> : null}
        <span className="mt-1 block text-[13.5px] break-words text-ink">{t("holder", { name: item.holderName ?? "—" })}</span>
      </span>
      <span className="text-[13.5px] text-ink-2">
        <span className="block font-medium text-ink">{t(`reasons.${item.reason}`)}</span>
        <span className="block font-mono">
          {t(`operators.${item.operator}`)} · {unbroken(formatCameroonPhone(item.phone))}
        </span>
        <span className="block text-muted">{!item.change ? t("first") : item.currentPhoneMasked ? t("replaces", { number: unbroken(item.currentPhoneMasked) }) : t("replacesNone")}</span>
      </span>
      <span className="flex flex-wrap gap-2 wide:justify-end">
        <a
          href={`tel:${item.phone}`}
          aria-label={t("callNamed", { phone: formatCameroonPhone(item.phone) })}
          className="inline-flex h-11 items-center rounded-button px-4 text-[14px] font-medium whitespace-nowrap text-ink underline underline-offset-4 focus-visible:ring-3 focus-visible:ring-accent/50 focus-visible:outline-none"
        >
          {t("call")}
        </a>
        <Button type="button" variant="ink" className={actionClass} aria-label={t("confirmNamed", { shop: item.storeName })} onClick={() => setAsking(true)}>
          {t("confirm")}
        </Button>
        <Button type="button" variant="outline" className={actionClass} aria-label={t("refuseNamed", { shop: item.storeName })} onClick={() => setAsking(false)}>
          {t("refuse")}
        </Button>
      </span>
      {asking === null ? null : <DecisionOverlay item={item} confirm={asking} onClose={() => setAsking(null)} onDone={leave} />}
    </li>
  );
}

/** The decision and its reason (10 to 500 characters); too short is said under the field. */
function DecisionOverlay({ item, confirm, onClose, onDone }: { item: OwnerPayoutNumber; confirm: boolean; onClose: () => void; onDone: () => void }) {
  const t = useTranslations("adminDesk.payouts");
  const [reason, setReason] = useState("");
  const [short, setShort] = useState(false);
  const [open, setOpen] = useState(true);
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const named = { shop: item.storeName };

  async function send() {
    const outcome = await decidePayoutNumber(item.id, confirm, reason);
    if (outcome.ok) toast.success(confirm ? t("confirmedToast", named) : t("refusedToast", named));
    else toast[outcome.error === "alreadyDecided" || outcome.error === "moved" ? "info" : "error"](t(`errors.${outcome.error}`));
    onDone();
  }

  return (
    <AlertOverlay
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onClose();
      }}
      title={confirm ? t("confirmTitle", named) : t("refuseTitle", named)}
      description={!confirm ? t("refuseDescription") : !item.change ? t("confirmFirst") : item.currentPhoneMasked ? t("confirmChange") : t("confirmChangeNoOld")}
      cancelLabel={t("cancel")}
      confirmLabel={confirm ? t("confirm") : t("refuse")}
      destructive={!confirm}
      onConfirm={() => {
        if (!payoutReasonFits(reason)) {
          setShort(true);
          field.current?.focus();
          return false;
        }
        void send();
        return true;
      }}
    >
      <Label htmlFor={id} className="mb-2 text-[13px] text-ink-2">
        {t("reason")}
      </Label>
      <Textarea
        ref={field}
        id={id}
        value={reason}
        maxLength={PAYOUT_REASON_MAX}
        rows={3}
        aria-invalid={short || undefined}
        onChange={(event) => {
          setReason(event.target.value);
          setShort(false);
        }}
      />
      {short ? (
        <p role="alert" className="mt-1.5 text-[13.5px] text-destructive">
          {t("reasonShort")}
        </p>
      ) : null}
    </AlertOverlay>
  );
}
