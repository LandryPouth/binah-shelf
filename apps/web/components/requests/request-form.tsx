"use client";

import { type BookCard, createApiClient, type RequestCondition } from "@binah/openapi-client";
import { type City, REQUEST_RULES, SEARCH_FILTERS, charLength, suggestQueryText } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { Checkbox } from "@binah/ui/components/checkbox";
import { FieldLegend, FieldSet } from "@binah/ui/components/field";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@binah/ui/components/input-group";
import { Label } from "@binah/ui/components/label";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/fields";
import { chipClass } from "@/components/seller/copy-fields";
import { Link, useRouter } from "@/i18n/navigation";
import { errorText } from "@/lib/api-errors";
import { useFormat } from "@/lib/format";
import { routes } from "@/lib/navigation";
import { useOverlays } from "@/lib/overlays";
import { consentHolds, type MyNotifications, setNotificationKind } from "@/lib/notifications-client";
import { type RequestDraft, postRequest } from "@/lib/requests";
import { bookHref, suggestListings } from "@/lib/search";
import { type CoverState, RequestCover } from "./request-cover";

const CONDITIONS: RequestCondition[] = ["NEW_ONLY", "USED", "ANY"];
const browserApi = createApiClient("/api");
/** How long the title rests before the suggestions are asked (a reader types on). */
const SUGGEST_DELAY_MS = 300;
/** The suggestions the form shows: the first few books already on sale. */
const SUGGESTIONS_MAX = 3;

type Field = "title" | "author" | "details" | "budget";

/** The first field a VALIDATION_FAILED names (`details: [{ field, rules }]`), if any. */
function fieldOf(details: unknown): string | undefined {
  if (!Array.isArray(details)) return undefined;
  const first: unknown = details[0];
  return typeof first === "object" && first !== null && "field" in first && typeof first.field === "string" ? first.field : undefined;
}

/**
 * The books already on sale whose title matches what the reader typed (story 11-04), from the
 * shared live search (`/v1/search/suggest`, never a home-made match). Quiet below its minimum
 * length, and on any failure: the form never waits on it.
 */
function useBookSuggestions(title: string, paused: boolean): BookCard[] {
  const query = paused ? null : suggestQueryText(title);
  // The books answered for one query: shown only while that query is still the one typed.
  const [answer, setAnswer] = useState<{ query: string; books: BookCard[] } | null>(null);
  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      suggestListings(query, controller.signal, browserApi)
        .then((results) => setAnswer({ query, books: results.items.slice(0, SUGGESTIONS_MAX) }))
        .catch(() => setAnswer({ query, books: [] }));
    }, SUGGEST_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);
  return query && answer?.query === query ? answer.books : [];
}

/**
 * « Demander un livre » (stories 11-01, 11-04, board Demande): title, author, edition or detail,
 * the condition accepted, the city, a budget and « Programme scolaire ». While the title is typed,
 * a book already on sale is offered: « Il est déjà en vente : voir », or « Le demander quand même »,
 * which links the request to it (it turns « Trouvé » by itself). Signed out, « Publier ma demande »
 * opens the sign-in modal and comes back here. The API decides; lengths and the budget are said
 * here too, before sending. `onDone` closes the mobile drawer. Signed in, a line says whether the
 * answers reach the reader on WhatsApp (story 11-03, `whatsapp`: their « Ce qu'on vous envoie »).
 */
export function RequestForm({
  signedIn,
  send = postRequest,
  onDone,
  whatsapp = null,
}: {
  signedIn: boolean;
  send?: typeof postRequest;
  onDone?: () => void;
  whatsapp?: MyNotifications | null;
}) {
  const t = useTranslations("requests.form");
  const tCity = useTranslations("search.filters");
  const tAll = useTranslations();
  const format = useFormat();
  const router = useRouter();
  const { openModal } = useOverlays();
  const id = useId();
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [details, setDetails] = useState("");
  const [condition, setCondition] = useState<RequestCondition>("ANY");
  const [city, setCity] = useState<City>(SEARCH_FILTERS.cities[0]);
  const [budget, setBudget] = useState("");
  const [school, setSchool] = useState(false);
  const [linked, setLinked] = useState<BookCard | null>(null);
  const [error, setError] = useState<{ field: Field; text: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [cover, setCover] = useState<CoverState>({ id: null, busy: false });
  // A new cover field after each send (the photo went with the request).
  const [coverKey, setCoverKey] = useState(0);
  const onCover = useCallback((state: CoverState) => setCover(state), []);
  const suggestions = useBookSuggestions(title, linked !== null);

  function check(): { field: Field; text: string } | null {
    const length = charLength(title.trim());
    if (length < REQUEST_RULES.titleMin) return { field: "title", text: t("tooShort", { min: REQUEST_RULES.titleMin }) };
    if (length > REQUEST_RULES.titleMax) return { field: "title", text: t("tooLong", { max: REQUEST_RULES.titleMax }) };
    if (charLength(author.trim()) > REQUEST_RULES.authorMax) return { field: "author", text: t("tooLongField", { max: REQUEST_RULES.authorMax }) };
    if (charLength(details.trim()) > REQUEST_RULES.detailsMax) return { field: "details", text: t("tooLongField", { max: REQUEST_RULES.detailsMax }) };
    const amount = budget === "" ? null : Number(budget);
    if (amount !== null && (amount < REQUEST_RULES.budgetMin || amount > REQUEST_RULES.budgetMax))
      return { field: "budget", text: t("budgetRange", { min: format.price(REQUEST_RULES.budgetMin), max: format.price(REQUEST_RULES.budgetMax) }) };
    return null;
  }

  function draft(): RequestDraft {
    return {
      title: title.trim(),
      city,
      acceptedCondition: condition,
      school,
      ...(author.trim() ? { author: author.trim() } : {}),
      ...(details.trim() ? { details: details.trim() } : {}),
      ...(budget ? { budgetXaf: Number(budget) } : {}),
      ...(linked ? { bookSlug: linked.slug } : {}),
      ...(cover.id ? { photoId: cover.id } : {}),
    };
  }

  function reset() {
    setTitle("");
    setAuthor("");
    setDetails("");
    setBudget("");
    setSchool(false);
    setLinked(null);
    setCoverKey((key) => key + 1);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!signedIn) {
      openModal("login", { next: routes.requests });
      return;
    }
    if (cover.busy) {
      toast.error(t("cover.wait"));
      return;
    }
    const problem = check();
    setError(problem);
    if (problem) return;
    setSending(true);
    const outcome = await send(draft());
    setSending(false);
    if (outcome.ok) {
      reset();
      toast.success(t("published", { city: tCity(`cities.${city}`) }));
      onDone?.();
      router.refresh();
    } else if (outcome.error === "signedOut") openModal("login", { next: routes.requests });
    else if (outcome.error === "rateLimited") toast.error(tAll("states.rateLimited"));
    else {
      const field = fieldOf(outcome.failure.details);
      setError({ field: field === "author" || field === "details" ? field : field === "budgetXaf" ? "budget" : "title", text: errorText(tAll, outcome.failure) });
    }
  }

  const invalid = (field: Field) => error?.field === field;
  const message = (field: Field) =>
    invalid(field) ? (
      <p id={`${id}-${field}-error`} role="alert" className="mt-2 text-[13px] text-accent-strong">
        {error!.text}
      </p>
    ) : null;

  return (
    <form onSubmit={submit} noValidate aria-label={t("label")} className="flex flex-col gap-5">
      <TextField
        id={`${id}-title`}
        label={t("title")}
        placeholder={t("titlePlaceholder")}
        value={title}
        onChange={(event) => {
          setTitle(event.target.value);
          setLinked(null);
        }}
        maxLength={REQUEST_RULES.titleMax + 20}
        invalid={invalid("title")}
        describedBy={`${id}-title-error`}
        autoComplete="off"
      >
        {message("title")}
        {linked ? (
          <p data-slot="request-linked" className="mt-2 text-[13px] text-ink-2">
            {t("linked", { title: linked.title })}{" "}
            <Button type="button" variant="link" className="h-auto p-0 text-[13px]" onClick={() => setLinked(null)}>
              {t("unlink")}
            </Button>
          </p>
        ) : suggestions.length > 0 ? (
          <ul aria-label={t("onSale")} className="mt-2 flex list-none flex-col gap-1.5 p-0">
            {suggestions.map((book) => (
              <li key={book.slug} data-slot="request-on-sale" className="rounded-field bg-paper px-3.5 py-2.5 text-[13.5px] text-ink-2">
                <span>
                  {t("onSale")}{" "}
                  <Link href={bookHref(book.slug)} className="font-medium text-ink underline underline-offset-2">
                    {t("onSaleSee")} « {book.title} »
                  </Link>{" "}
                  <span className="text-muted">{t("onSaleShops", { shops: book.shopsCount, price: format.price(book.minPriceXaf) })}</span>
                </span>
                <Button type="button" variant="link" className="ml-1 h-auto p-0 text-[13px]" onClick={() => setLinked(book)}>
                  {t("askAnyway")}
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </TextField>
      <TextField
        id={`${id}-author`}
        label={t("author")}
        labelAside={<span className="text-[13px] text-muted">{t("authorHint")}</span>}
        placeholder={t("authorPlaceholder")}
        value={author}
        onChange={(event) => setAuthor(event.target.value)}
        maxLength={REQUEST_RULES.authorMax + 20}
        invalid={invalid("author")}
        describedBy={`${id}-author-error`}
        autoComplete="off"
      >
        {message("author")}
      </TextField>
      <TextField
        id={`${id}-details`}
        label={t("details")}
        labelAside={<span className="text-[13px] text-muted">{t("detailsHint")}</span>}
        placeholder={t("detailsPlaceholder")}
        value={details}
        onChange={(event) => setDetails(event.target.value)}
        maxLength={REQUEST_RULES.detailsMax + 20}
        invalid={invalid("details")}
        describedBy={`${id}-details-error`}
        autoComplete="off"
      >
        {message("details")}
      </TextField>
      <FieldSet className="block min-w-0">
        <FieldLegend variant="label" id={`${id}-condition`} className="mb-2 font-normal text-ink-2 data-[variant=label]:text-[13px]">
          {t("condition")}
        </FieldLegend>
        <ToggleGroup
          type="single"
          value={condition}
          onValueChange={(next) => next && setCondition(next as RequestCondition)}
          spacing={2}
          aria-labelledby={`${id}-condition`}
          className="flex-wrap"
        >
          {CONDITIONS.map((each) => (
            <ToggleGroupItem key={each} value={each} variant="outline" className={chipClass}>
              {t(`conditions.${each}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </FieldSet>
      <FieldSet className="block min-w-0">
        <FieldLegend variant="label" id={`${id}-city`} className="mb-2 font-normal text-ink-2 data-[variant=label]:text-[13px]">
          {t("city")}
        </FieldLegend>
        <ToggleGroup type="single" value={city} onValueChange={(next) => next && setCity(next as City)} spacing={2} aria-labelledby={`${id}-city`} className="flex-wrap">
          {SEARCH_FILTERS.cities.map((each) => (
            <ToggleGroupItem key={each} value={each} variant="outline" className={chipClass}>
              {tCity(`cities.${each}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </FieldSet>
      <div className="grid gap-4 desktop:grid-cols-2 desktop:items-end">
        <div>
          <Label htmlFor={`${id}-budget`} className="mb-2 text-[13px] text-ink-2">
            {t("budget")}
          </Label>
          <InputGroup className="h-12 rounded-field border-line bg-surface">
            <InputGroupInput
              id={`${id}-budget`}
              inputMode="numeric"
              value={budget}
              onChange={(event) => setBudget(event.target.value.replace(/\D/g, "").slice(0, 7))}
              aria-invalid={invalid("budget") || undefined}
              aria-describedby={invalid("budget") ? `${id}-budget-error` : undefined}
              className="text-[15px] text-ink"
            />
            <InputGroupAddon align="inline-end">
              <InputGroupText className="font-mono">{t("budgetUnit")}</InputGroupText>
            </InputGroupAddon>
          </InputGroup>
          {message("budget")}
        </div>
        <div className="flex h-12 items-center gap-3">
          <Checkbox id={`${id}-school`} className="size-5" checked={school} onCheckedChange={(next) => setSchool(next === true)} />
          <Label htmlFor={`${id}-school`} className="text-[14px] text-ink">
            {t("school")}
          </Label>
        </div>
      </div>
      {signedIn ? <RequestCover key={coverKey} onChange={onCover} /> : null}
      <div>
        <Button type="submit" variant="ink" disabled={sending} className="h-12 w-full px-[22px] text-[14.5px]">
          {sending ? t("sending") : t("submit")}
        </Button>
        <p className="mt-3 text-[12.5px] text-muted">{t("privacy")}</p>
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
