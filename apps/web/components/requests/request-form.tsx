"use client";

import { type City, REQUEST_RULES, SEARCH_FILTERS, charLength } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { Checkbox } from "@binah/ui/components/checkbox";
import { Label } from "@binah/ui/components/label";
import { FieldLegend, FieldSet } from "@binah/ui/components/field";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/fields";
import { chipClass } from "@/components/seller/copy-fields";
import { Link, useRouter } from "@/i18n/navigation";
import { errorText } from "@/lib/api-errors";
import { routes } from "@/lib/navigation";
import { useOverlays } from "@/lib/overlays";
import { consentHolds, type MyNotifications, setNotificationKind } from "@/lib/notifications-client";
import { postRequest } from "@/lib/requests";

/**
 * « Demander un livre » (story 11-01, board Demande reduced to the title and the city): signed
 * out, « Publier ma demande » opens the sign-in modal and comes back here. The API decides (length,
 * contact details); the length is said here too, before sending. Signed in, a line says whether the
 * answers reach the reader on WhatsApp (story 11-03, `whatsapp`: their « Ce qu'on vous envoie »).
 */
export function RequestForm({
  signedIn,
  send = postRequest,
  whatsapp = null,
}: {
  signedIn: boolean;
  send?: typeof postRequest;
  whatsapp?: MyNotifications | null;
}) {
  const t = useTranslations("requests.form");
  const tCity = useTranslations("search.filters");
  const tAll = useTranslations();
  const router = useRouter();
  const { openModal } = useOverlays();
  const id = useId();
  const [title, setTitle] = useState("");
  const [city, setCity] = useState<City>(SEARCH_FILTERS.cities[0]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!signedIn) {
      openModal("login", { next: routes.requests });
      return;
    }
    const length = charLength(title.trim());
    if (length < REQUEST_RULES.titleMin) return setError(t("tooShort", { min: REQUEST_RULES.titleMin }));
    if (length > REQUEST_RULES.titleMax) return setError(t("tooLong", { max: REQUEST_RULES.titleMax }));
    setError(null);
    setSending(true);
    const outcome = await send(title.trim(), city);
    setSending(false);
    if (outcome.ok) {
      setTitle("");
      toast.success(t("published", { city: tCity(`cities.${city}`) }));
      router.refresh();
    } else if (outcome.error === "signedOut") openModal("login", { next: routes.requests });
    else if (outcome.error === "rateLimited") toast.error(tAll("states.rateLimited"));
    else setError(errorText(tAll, outcome.failure));
  }

  return (
    <form onSubmit={submit} noValidate aria-label={t("label")} className="mt-8 flex max-w-[640px] flex-col gap-6">
      <TextField
        id={`${id}-title`}
        label={t("title")}
        placeholder={t("titlePlaceholder")}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        maxLength={REQUEST_RULES.titleMax + 20}
        invalid={error !== null}
        describedBy={`${id}-error`}
        autoComplete="off"
      >
        {error ? (
          <p id={`${id}-error`} role="alert" className="mt-2 text-[13px] text-accent-strong">
            {error}
          </p>
        ) : null}
      </TextField>
      <FieldSet className="block min-w-0">
        <FieldLegend variant="label" id={`${id}-city`} className="mb-2 font-normal text-ink-2 data-[variant=label]:text-[13px]">
          {t("city")}
        </FieldLegend>
        <ToggleGroup
          type="single"
          value={city}
          onValueChange={(next) => next && setCity(next as City)}
          spacing={2}
          aria-labelledby={`${id}-city`}
          className="flex-wrap"
        >
          {SEARCH_FILTERS.cities.map((each) => (
            <ToggleGroupItem key={each} value={each} variant="outline" className={chipClass}>
              {tCity(`cities.${each}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </FieldSet>
      <div>
        <Button type="submit" variant="ink" disabled={sending} className="h-12 px-[22px] text-[14.5px]">
          {sending ? t("sending") : t("submit")}
        </Button>
        <p className="mt-3 text-[13px] text-muted">{t("privacy")}</p>
        {signedIn && whatsapp ? <WhatsAppLine value={whatsapp} /> : null}
      </div>
    </form>
  );
}

/**
 * « Me prévenir sur WhatsApp au … » (story 11-03): ticked while the reader's yes holds and
 * « Réponses à mes demandes » is on; unticking turns that kind off, never the whole consent.
 * Without a yes for the current number, « Confirmer mon numéro » leads to « Ce qu'on vous envoie ».
 */
function WhatsAppLine({ value }: { value: MyNotifications }) {
  const t = useTranslations("requests.form");
  const id = useId();
  const [current, setCurrent] = useState(value);
  const [busy, setBusy] = useState(false);
  const settings = `${routes.account}#notifications`;
  const failed = useTranslations("notificationPrefs")("errors.failed");

  if (current.optedOut && consentHolds(current))
    return (
      <p className="mt-3 text-[13px] text-ink-2">
        {t("whatsappStopped")}{" "}
        <Link href={settings} className="font-medium text-ink underline underline-offset-3">
          {t("whatsappSettings")}
        </Link>
      </p>
    );
  if (!consentHolds(current) || !current.consent)
    return (
      <p className="mt-3 text-[13px] text-ink-2">
        <Link href={settings} className="font-medium text-ink underline underline-offset-3">
          {t("whatsappConfirm")}
        </Link>{" "}
        {t("whatsappConfirmHint")}
      </p>
    );

  const masked = current.consent.phoneMasked;
  const answered = current.kinds.find((k) => k.kind === "REQUEST_ANSWERED")?.enabled === true;
  async function toggle(next: boolean) {
    if (busy) return;
    setBusy(true);
    const outcome = await setNotificationKind("REQUEST_ANSWERED", next);
    setBusy(false);
    if (outcome.ok) setCurrent(outcome.notifications);
    else toast.error(failed);
  }
  return (
    <div className="mt-3 flex items-center gap-2.5">
      <Checkbox id={id} checked={answered} disabled={busy} onCheckedChange={(next) => toggle(next === true)} className="size-5" />
      <Label htmlFor={id} className="text-[14px] font-normal text-ink">
        {t.rich("whatsapp", { number: () => <b className="font-mono font-medium whitespace-nowrap">{masked}</b> })}
      </Label>
    </div>
  );
}
