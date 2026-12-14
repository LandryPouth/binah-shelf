"use client";

import { type City, REQUEST_RULES, SEARCH_FILTERS, charLength } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { FieldLegend, FieldSet } from "@binah/ui/components/field";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/fields";
import { chipClass } from "@/components/seller/copy-fields";
import { useRouter } from "@/i18n/navigation";
import { errorText } from "@/lib/api-errors";
import { routes } from "@/lib/navigation";
import { useOverlays } from "@/lib/overlays";
import { postRequest } from "@/lib/requests";

/**
 * « Demander un livre » (story 11-01, board Demande reduced to the title and the city): signed
 * out, « Publier ma demande » opens the sign-in modal and comes back here. The API decides (length,
 * contact details); the length is said here too, before sending.
 */
export function RequestForm({ signedIn, send = postRequest }: { signedIn: boolean; send?: typeof postRequest }) {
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
      </div>
    </form>
  );
}
