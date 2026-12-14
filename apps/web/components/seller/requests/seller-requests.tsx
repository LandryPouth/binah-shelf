"use client";

import { type AnswerAvailability, type BookCard, type BookCondition, createApiClient, type SellerRequest, type SellerRequestCounts } from "@binah/openapi-client";
import { REQUEST_RULES, suggestQueryText } from "@binah/shared";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button, buttonVariants } from "@binah/ui/components/button";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@binah/ui/components/input-group";
import { Label } from "@binah/ui/components/label";
import { ScrollArea } from "@binah/ui/components/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@binah/ui/components/select";
import { Tabs, TabsList, TabsTrigger } from "@binah/ui/components/tabs";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { fieldClass } from "@/components/auth/fields";
import { Link, useRouter } from "@/i18n/navigation";
import { errorText } from "@/lib/api-errors";
import { useFormat } from "@/lib/format";
import { answerConditions, answerRequest, AVAILABILITIES, putOnSaleHref, reportRequest } from "@/lib/requests";
import type { SellerRequestTab } from "@/lib/requests-server";
import { routes } from "@/lib/navigation";
import { suggestListings } from "@/lib/search";

const TABS: SellerRequestTab[] = ["popular", "mine-shelves", "school", "answered"];
const COUNT_KEY = { popular: "popular", "mine-shelves": "mineShelves", school: "school", answered: "answered" } as const;
const browserApi = createApiClient("/api");
/** The books offered for an unlinked request: the first few the live search finds for its title. */
const SUGGESTIONS_MAX = 3;

/** A chip of the app (`ToggleGroupItem`, as stock-correction.tsx), the chosen one in ink. */
const chip =
  "h-11 rounded-full border-line bg-surface px-4 text-[14px] font-medium text-ink-2 data-[state=on]:border-ink data-[state=on]:bg-ink data-[state=on]:text-paper data-[state=on]:hover:bg-ink data-[state=on]:hover:text-paper";

/**
 * The tabs of « Demandes » (story 11-05, board Vendeur-demandes): « Les plus demandés », « Dans mes
 * rayons · N », « Scolaire », « Mes réponses · N ». A tab is the page's `?tab=`: the server reads it.
 */
export function SellerRequestTabs({ tab, counts }: { tab: SellerRequestTab; counts: SellerRequestCounts }) {
  const t = useTranslations("sellerRequests");
  const router = useRouter();
  return (
    <Tabs value={tab} onValueChange={(value) => router.replace(value === "popular" ? routes.sellerRequests : `${routes.sellerRequests}?tab=${value}`, { scroll: false })}>
      {/* Four tabs overflow a phone: they scroll sideways, the bar flush on the list's edge. */}
      <ScrollArea orientation="horizontal" className="mt-7 w-full">
        <TabsList variant="line" aria-label={t("tabs.label")} className="h-auto w-max justify-start gap-1 p-0">
          {TABS.map((name) => (
            <TabsTrigger key={name} value={name} className="h-11 flex-none px-3.5 text-[14px] text-muted data-active:text-ink">
              {t(`tabs.${name}`, { count: counts[COUNT_KEY[name]] })}
            </TabsTrigger>
          ))}
        </TabsList>
      </ScrollArea>
    </Tabs>
  );
}

/**
 * « Ce que les lecteurs n'ont pas trouvé » (stories 11-01, 11-05, boards Vendeur-demandes and
 * Vendeur-demandes-mobile): rows, never cards, under a 2 px ink rule. Never the reader: the API
 * sends only what the request asks for.
 */
export function SellerRequests({ items, send = answerRequest, report = reportRequest }: { items: SellerRequest[]; send?: typeof answerRequest; report?: typeof reportRequest }) {
  const t = useTranslations("sellerRequests");
  return (
    <ul aria-label={t("listLabel")} className="m-0 mt-4 list-none border-t-2 border-ink p-0">
      {items.map((request) => (
        <RequestRow key={request.id} request={request} send={send} report={report} />
      ))}
    </ul>
  );
}

type Answered = { priceXaf: number; condition: BookCondition | null; availability: AnswerAvailability | null };

/**
 * The books the live search finds for an unlinked request's title (shared `/v1/search/suggest`,
 * never a home-made match), asked once when the form opens; quiet on any failure.
 */
function useBookChoices(title: string, asked: boolean): BookCard[] {
  const [books, setBooks] = useState<BookCard[]>([]);
  useEffect(() => {
    const query = asked ? suggestQueryText(title) : null;
    if (!query) return;
    const controller = new AbortController();
    suggestListings(query, controller.signal, browserApi)
      .then((results) => setBooks(results.items.slice(0, SUGGESTIONS_MAX)))
      .catch(() => setBooks([]));
    return () => controller.abort();
  }, [title, asked]);
  return books;
}

function RequestRow({ request, send, report }: { request: SellerRequest; send: typeof answerRequest; report: typeof reportRequest }) {
  const t = useTranslations("sellerRequests");
  const tAll = useTranslations();
  const tBook = useTranslations("book");
  const tForm = useTranslations("requests.form");
  const format = useFormat();
  const router = useRouter();
  const id = useId();
  const conditions = answerConditions(request.acceptedCondition);
  const [open, setOpen] = useState(false);
  const [condition, setCondition] = useState<BookCondition>(conditions[0]!);
  const [price, setPrice] = useState(request.suggestedPriceXaf === null ? "" : String(request.suggestedPriceXaf));
  const [availability, setAvailability] = useState<AnswerAvailability>("IN_SHOP");
  const [bookSlug, setBookSlug] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [answered, setAnswered] = useState<Answered | null>(null);
  const [answeredElsewhere, setAnsweredElsewhere] = useState(false);
  // Reported already (story 11-05 review): the list says so, the button stays « Signalée » after a reload.
  const [reported, setReported] = useState(request.reportedByMe);
  const [confirmingReport, setConfirmingReport] = useState(false);
  const firstField = useRef<HTMLButtonElement>(null);
  const books = useBookChoices(request.title, open && request.book === null);
  // « Je l'ai » opens the form: the focus goes to its first field, as the tap asked for it.
  useEffect(() => {
    if (open) firstField.current?.focus();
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
    const outcome = await send(request.id, { priceXaf, condition, availability, ...(bookSlug && { bookSlug }) });
    setSending(false);
    if (outcome.ok) {
      setAnswered({ priceXaf, condition, availability });
      setOpen(false);
      toast.success(t("sent"));
      router.refresh();
      return;
    }
    if (outcome.error === "signedOut") return router.refresh();
    if (outcome.error === "rateLimited") return void toast.error(tAll("states.rateLimited"));
    setError(errorText(tAll, outcome.failure));
    // Answered already (another tab, a double tap): said, and the row turns answered with the price on record.
    if (outcome.failure.code === "ALREADY_ANSWERED") {
      setAnsweredElsewhere(true);
      setOpen(false);
      router.refresh();
    }
  }

  async function signal() {
    const outcome = await report(request.id);
    if (outcome.ok) {
      setReported(true);
      toast.success(t("reported"));
      return;
    }
    if (outcome.error === "signedOut") return router.refresh();
    toast.error(outcome.error === "rateLimited" ? tAll("states.rateLimited") : errorText(tAll, outcome.failure));
  }

  // The answer: this row's own right after « Envoyer », the API's after a reload.
  const mine: Answered | null = answered ?? request.myAnswer ?? (request.myPriceXaf !== null ? { priceXaf: request.myPriceXaf, condition: null, availability: null } : null);
  const done = request.answeredByMe || mine !== null || answeredElsewhere;
  const byline = [request.author, request.details].filter(Boolean).join(" · ");
  return (
    <li data-slot="seller-request" className="border-b border-line py-5 desktop:py-6">
      <div className="grid grid-cols-[62px_minmax(0,1fr)] gap-x-3.5 gap-y-3 desktop:grid-cols-[90px_minmax(0,1fr)_170px_150px] desktop:items-start desktop:gap-x-7">
        <p className="m-0 flex flex-col leading-none">
          <span className="font-serif text-[40px] text-ink desktop:text-[56px]">{request.readers}</span>
          <span className="mt-1 font-mono text-[11px] tracking-[0.06em] text-muted uppercase">{t("readers", { count: request.readers })}</span>
        </p>
        <div className="min-w-0">
          <h2 className="m-0 font-serif text-[23px] leading-[1.1] font-normal text-ink desktop:text-[28px]">
            {request.title}
            {request.onMyShelves ? (
              <>
                <span data-slot="shelf-dot" aria-hidden="true" className="ml-2 inline-block size-[9px] translate-y-[-4px] rounded-full bg-ok" />
                <span className="sr-only">{t("hadIt")}</span>
              </>
            ) : null}
          </h2>
          {byline ? <p className="mt-1 text-[14px] text-muted">{byline}</p> : null}
          <p className="mt-1 text-[13px] text-muted">
            {t("asked", { date: format.date(request.createdAt) })}
            {request.school ? ` · ${t("school")}` : null}
          </p>
        </div>
        <div className="col-start-2 text-[13.5px] text-ink-2 desktop:col-start-auto">
          <p className="m-0">{request.budgetXaf === null ? t("anyBudget") : t("budget", { price: format.price(request.budgetXaf) })}</p>
          <p className="m-0 text-muted">{tForm(`conditions.${request.acceptedCondition}`)}</p>
        </div>
        <div className="col-span-2 flex flex-wrap items-center gap-2 desktop:col-span-1 desktop:flex-col desktop:items-stretch">
          {done ? (
            <>
              <p data-slot="answered" className="m-0 text-[14px] font-medium text-ok">
                {mine ? t("answeredAt", { price: format.price(mine.priceXaf) }) : t("answered")}
              </p>
              {mine ? (
                <Link href={putOnSaleHref(request, mine)} className={buttonVariants({ variant: "ink", className: "h-11 px-5 text-[14px]" })}>
                  {t("putOnSale")}
                </Link>
              ) : null}
            </>
          ) : (
            <Button type="button" variant={open ? "outline" : "ink"} className="h-11 px-5 text-[14px]" aria-expanded={open} onClick={() => setOpen((now) => !now)}>
              {open ? t("cancel") : t("have")}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            disabled={reported}
            className={cn("h-11 px-3 text-[13px] text-muted", focusRing)}
            onClick={() => setConfirmingReport(true)}
          >
            {reported ? t("reportDone") : t("report")}
          </Button>
          <AlertOverlay
            open={confirmingReport}
            onOpenChange={setConfirmingReport}
            title={t("reportConfirm.title", { title: request.title })}
            description={t("reportConfirm.description")}
            cancelLabel={t("cancel")}
            confirmLabel={t("report")}
            onConfirm={() => void signal()}
          />
        </div>
      </div>
      {open && !done ? (
        <form
          onSubmit={submit}
          noValidate
          aria-label={t("formLabel", { title: request.title })}
          className="mt-5 grid gap-4 desktop:ml-[118px] desktop:grid-cols-[minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto] desktop:items-end"
        >
          <div>
            <p id={`${id}-condition`} className="mb-2 text-[13px] text-ink-2">
              {t("condition")}
            </p>
            <ToggleGroup
              type="single"
              variant="outline"
              spacing={2}
              value={condition}
              onValueChange={(value) => value && setCondition(value as BookCondition)}
              aria-labelledby={`${id}-condition`}
              className="flex-wrap"
            >
              {conditions.map((option, index) => (
                <ToggleGroupItem key={option} value={option} ref={index === 0 ? firstField : undefined} className={chip}>
                  {tBook(`conditions.${option}`)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <div>
            <Label htmlFor={`${id}-price`} className="mb-2 text-[13px] text-ink-2">
              {t("price")}
            </Label>
            <InputGroup className="h-11">
              <InputGroupInput
                id={`${id}-price`}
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
          <div>
            <Label htmlFor={`${id}-availability`} className="mb-2 text-[13px] text-ink-2">
              {t("availability")}
            </Label>
            <Select value={availability} onValueChange={(value) => setAvailability(value as AnswerAvailability)}>
              <SelectTrigger id={`${id}-availability`} className={cn(fieldClass, "w-full data-[size=default]:h-11")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {AVAILABILITIES.map((option) => (
                  <SelectItem key={option} value={option}>
                    {t(`availabilityOptions.${option}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" variant="default" disabled={sending} className="h-11 px-5 text-[14px]">
            {sending ? t("sending") : t("sendTo", { count: request.readers })}
          </Button>
          {books.length > 0 ? (
            <div className="desktop:col-span-4">
              <p id={`${id}-book`} className="mb-2 text-[13px] text-ink-2">
                {t("whichBook")}
              </p>
              <ToggleGroup
                type="single"
                variant="outline"
                spacing={2}
                value={bookSlug}
                onValueChange={setBookSlug}
                aria-labelledby={`${id}-book`}
                className="flex-wrap"
              >
                {books.map((book) => (
                  <ToggleGroupItem key={book.slug} value={book.slug} className={chip}>
                    {t("bookChoice", { title: book.title, author: book.author })}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
          ) : null}
          {error ? (
            <p id={`${id}-error`} role="alert" className="text-[13px] text-accent-strong desktop:col-span-4">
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
