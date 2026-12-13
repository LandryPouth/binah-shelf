"use client";

import type { SellerRequest } from "@binah/openapi-client";
import { REQUEST_RULES } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@binah/ui/components/input-group";
import { Label } from "@binah/ui/components/label";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { errorText } from "@/lib/api-errors";
import { useFormat } from "@/lib/format";
import { answerRequest } from "@/lib/requests";

/**
 * « Ce que les lecteurs n'ont pas trouvé » (story 11-01, board Vendeur-demandes reduced): one row per
 * open request of the shop's city, « Je l'ai » opens the price field and « Envoyer » answers. Never
 * the reader: the API sends only the title, the city and the date.
 */
export function SellerRequests({ items, send = answerRequest }: { items: SellerRequest[]; send?: typeof answerRequest }) {
  const t = useTranslations("sellerRequests");
  return (
    <ul aria-label={t("listLabel")} className="m-0 mt-8 list-none border-t-2 border-ink p-0">
      {items.map((request) => (
        <RequestRow key={request.id} request={request} send={send} />
      ))}
    </ul>
  );
}

function RequestRow({ request, send }: { request: SellerRequest; send: typeof answerRequest }) {
  const t = useTranslations("sellerRequests");
  const tAll = useTranslations();
  const format = useFormat();
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [answered, setAnswered] = useState<number | null>(null);
  const [answeredElsewhere, setAnsweredElsewhere] = useState(false);
  const priceField = useRef<HTMLInputElement>(null);
  // « Je l'ai » opens the price field: the focus goes to it, as the tap asked for it.
  useEffect(() => {
    if (open) priceField.current?.focus();
  }, [open]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const priceXaf = Number(price);
    if (!Number.isInteger(priceXaf) || priceXaf < REQUEST_RULES.priceMin || priceXaf > REQUEST_RULES.priceMax) {
      setError(t("priceInvalid", { min: format.price(REQUEST_RULES.priceMin), max: format.price(REQUEST_RULES.priceMax) }));
      return;
    }
    setError(null);
    setSending(true);
    const outcome = await send(request.id, priceXaf);
    setSending(false);
    if (outcome.ok) {
      setAnswered(priceXaf);
      setOpen(false);
      toast.success(t("sent"));
      return;
    }
    if (outcome.error === "signedOut") return router.refresh();
    if (outcome.error === "rateLimited") return void toast.error(tAll("states.rateLimited"));
    // Answered already (another tab, a double tap): the row turns answered, with the price on record.
    setError(errorText(tAll, outcome.failure));
    // Answered already (another tab, a double tap): said, and the row turns answered with the price on record.
    if (outcome.failure.code === "ALREADY_ANSWERED") {
      setAnsweredElsewhere(true);
      setOpen(false);
      router.refresh();
    }
  }

  const done = request.answeredByMe || answered !== null || answeredElsewhere;
  // The price answered: this row's own right after « Envoyer », the API's after a reload.
  const answeredPrice = answered ?? request.myPriceXaf ?? null;
  return (
    <li data-slot="seller-request" className="border-b border-line px-1 py-5">
      <div className="grid gap-3 desktop:grid-cols-[minmax(0,1fr)_auto] desktop:items-center desktop:gap-6">
        <span className="min-w-0">
          <span className="block truncate font-serif text-[22px] leading-[1.1] text-ink">{request.title}</span>
          <span className="mt-1 block text-[13px] text-muted">{t("asked", { date: format.date(request.createdAt) })}</span>
        </span>
        {done ? (
          <span className="text-[14px] font-medium text-muted">{answeredPrice !== null ? t("answeredAt", { price: format.price(answeredPrice) }) : t("answered")}</span>
        ) : open ? null : (
          <Button type="button" variant="ink" className="h-11 justify-self-start px-5 text-[14px]" onClick={() => setOpen(true)}>
            {t("have")}
          </Button>
        )}
      </div>
      {open && !done ? (
        <form onSubmit={submit} noValidate className="mt-4 flex flex-wrap items-end gap-3">
          <div className="w-full max-w-[220px]">
            <Label htmlFor={`${id}-price`} className="mb-2 text-[13px] text-ink-2">
              {t("price")}
            </Label>
            <InputGroup className="h-11">
              <InputGroupInput
                id={`${id}-price`}
                ref={priceField}
                inputMode="numeric"
                value={price}
                onChange={(event) => setPrice(event.target.value.replace(/\D/g, ""))}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : undefined}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupText>{t("currency")}</InputGroupText>
              </InputGroupAddon>
            </InputGroup>
          </div>
          <Button type="submit" variant="ink" disabled={sending} className="h-11 px-5 text-[14px]">
            {sending ? t("sending") : t("send")}
          </Button>
          <Button type="button" variant="ghost" className="h-11 px-4 text-[14px]" onClick={() => setOpen(false)}>
            {t("cancel")}
          </Button>
          {error ? (
            <p id={`${id}-error`} role="alert" className="w-full text-[13px] text-accent-strong">
              {error}
            </p>
          ) : null}
        </form>
      ) : null}
      {done && error ? (
        <p role="alert" className="mt-3 text-[13px] text-muted">
          {error}
        </p>
      ) : null}
    </li>
  );
}
