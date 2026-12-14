"use client";

import type { SellerEdition } from "@binah/openapi-client";
import { validationText } from "@/lib/api-errors";
import { Button } from "@binah/ui/components/button";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link, useRouter } from "@/i18n/navigation";
import { isbn13Of } from "@binah/shared";
import { useTrackLoading } from "@/lib/loading";
import { useTranslations } from "next-intl";
import { type FormEvent, type ReactNode, useCallback, useId, useState } from "react";
import { toast } from "sonner";
import { type BookErrors, type BookValues, bookOf, checkBook, EMPTY_BOOK, isEmptyBook } from "@/lib/book-fields";
import { routes } from "@/lib/navigation";
import { listingHref } from "@/lib/search";
import { type CopyErrors, type CopyField, type CopyValues, checkCopy, checkPhotos, copyRefusalTexts, createListing, EMPTY_COPY, readPrice } from "@/lib/seller-listings";
import { BookFields } from "./book-fields";
import { OtherTitleField } from "./other-title-field";
import { checkOtherTitle, EMPTY_OTHER_TITLE, type OtherTitleError, type OtherTitleValues, otherTitleBody } from "@/lib/other-title";
import { CopyFields } from "./copy-fields";
import { EditionCover, useEditionCover } from "./edition-cover";
import { ListingPhotos, type PhotosState } from "./listing-photos";
import { ListingPreview } from "./listing-preview";
import { TableOfContentsPhoto, type TableOfContentsState } from "./table-of-contents-photo";
import { PHOTO_RULES } from "@binah/shared";

/** A numbered section of the board (`.blk`): a 2 px ink rule, its number in mono blue, a serif title. */
export function Section({ number, title, aside, children }: { number: string; title: string; aside?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mb-11 border-t-2 border-ink pt-5 desktop:mb-13">
      <h2 id={id} className="flex flex-wrap items-baseline gap-3.5 font-serif text-[28px] leading-none font-normal text-ink desktop:text-[34px]">
        <span className="font-mono text-[13px] font-medium text-accent">{number}</span>
        {title}
        {aside}
      </h2>
      {children}
    </section>
  );
}

type FormError = "notApproved" | "rateLimited" | "failed";

/** « Le livre » as the preview reads it: what the seller typed, as an edition would show. */
export function previewOf(book: BookValues): SellerEdition | null {
  const title = book.title.trim();
  if (!title) return null;
  return { id: "", workId: "", title, author: book.author.trim(), publisher: null, format: null, publishedYear: null, isbn: null, language: null, rayon: null, pages: null };
}

/** « Effacer » beside « Le livre »: empties the section. */
export function ClearBook({ onClear }: { onClear: () => void }) {
  const t = useTranslations("listingForm.book");
  return (
    <Button type="button" variant="outline" onClick={onClear} className="ml-auto h-11 self-center rounded-full border-line-strong bg-transparent px-4 font-sans text-[14px]">
      {t("clear")}
    </Button>
  );
}

/**
 * The book of the one form (story 04-07): the values, the suggestion tapped (a hint the API reads
 * with them), the errors said, and the book an ISBN typed belongs to. Shared by « Ajouter un
 * livre » and the edit view.
 */
export function useBookState(initial: BookValues, initialEditionId: string | null) {
  const [values, setValues] = useState<BookValues>(initial);
  const [fromEditionId, setFromEditionId] = useState<string | null>(initialEditionId);
  const [filled, setFilled] = useState(false);
  const [errors, setErrors] = useState<BookErrors>({});
  const [isbnOther, setIsbnOther] = useState<SellerEdition | null>(null);
  const change = (patch: Partial<BookValues>) => {
    setValues((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const field of Object.keys(patch)) delete next[field as keyof BookErrors];
      return next;
    });
    if ("isbn" in patch || "title" in patch || "author" in patch) setIsbnOther(null);
    // A new title or author is another book: the suggestion tapped no longer says which (the API then reads the fields).
    if ("title" in patch || "author" in patch) {
      setFromEditionId(null);
      setFilled(false);
    }
  };
  const pick = (edition: SellerEdition) => {
    setValues(bookOf(edition));
    setFromEditionId(edition.id);
    setFilled(true);
    setErrors({});
    setIsbnOther(null);
  };
  const clear = () => {
    setValues(EMPTY_BOOK);
    setFromEditionId(null);
    setFilled(false);
    setErrors({});
    setIsbnOther(null);
  };
  return { values, fromEditionId, filled, errors, isbnOther, change, pick, clear, setErrors, setIsbnOther };
}

/** The copy's other title (story 15-03): the field's values, and the error said until it changes. */
export function useOtherTitleState(initial: OtherTitleValues) {
  const [values, setValues] = useState<OtherTitleValues>(initial);
  const [error, setError] = useState<OtherTitleError | undefined>(undefined);
  const change = (next: OtherTitleValues) => {
    setValues(next);
    setError(undefined);
  };
  const reset = (next: OtherTitleValues) => {
    setValues(next);
    setError(undefined);
  };
  return { values, error, change, reset, setError };
}

/**
 * « Ajouter un livre » in one form (story 04-07, boards Vendeur-ajout and Vendeur-ajout-mobile):
 * 01 « Le livre » (title with suggestions, author, the optional details), 02 « Votre exemplaire »,
 * 03 « Photos de l'exemplaire » (story 04-03; at least one to publish, whatever the condition), 04
 * « Remise » « à venir » (epic 07), then « Publier sur ma vitrine » or « Garder en brouillon »,
 * beside « Ce que verront les lecteurs » (below the form on a phone, as on the board). Published,
 * the copy is online at once: nobody reviews it (décidé par le propriétaire le 05/12/2026). The
 * rules are said before sending; the API decides which book the copy joins. A send in flight
 * disables both buttons (a double tap is one copy). Then the form starts again for the next book.
 */
export function ListingForm({
  shopName,
  photosAvailable = true,
  prefill,
}: {
  shopName: string;
  photosAvailable?: boolean;
  /** « Mettre en vente » of a request (story 11-05): the book, the price and the condition answered; the photo is still asked. */
  prefill?: { book: Partial<BookValues>; copy: Partial<CopyValues> };
}) {
  const t = useTranslations("listingForm");
  const router = useRouter();
  const id = useId();
  const trackLoading = useTrackLoading();
  const book = useBookState(prefill ? { ...EMPTY_BOOK, ...prefill.book } : EMPTY_BOOK, null);
  const other = useOtherTitleState(EMPTY_OTHER_TITLE);
  const [values, setValues] = useState<CopyValues>(prefill ? { ...EMPTY_COPY, ...prefill.copy } : EMPTY_COPY);
  const [errors, setErrors] = useState<CopyErrors>({});
  // A server refusal's sentence per field, in the page's language (story 12-02): shown while its error stands.
  const [serverTexts, setServerTexts] = useState<Partial<Record<CopyField, string>>>({});
  const tAll = useTranslations();
  const [formError, setFormError] = useState<FormError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<"publish" | "draft" | null>(null);
  const [round, setRound] = useState(0);
  const [photos, setPhotos] = useState<PhotosState>({ ids: [], busy: false, failed: false, main: null, mainUploadId: null });
  const photosChanged = useCallback((next: PhotosState) => {
    setPhotos(next);
    setErrors(({ photos: _photos, ...rest }) => rest);
  }, []);
  // Story 11-05: « Table des matières (si possible) ».
  const [toc, setToc] = useState<TableOfContentsState>({ uploadId: null, busy: false, failed: false });
  const tocChanged = useCallback((next: TableOfContentsState) => {
    setToc(next);
    setErrors(({ photos: _photos, ...rest }) => rest);
  }, []);
  const notApproved = useCallback(() => setFormError("notApproved"), []);
  // Story 15-01: the edition's cover for the ISBN typed, kept unless the seller unchecks it.
  const cover = useEditionCover(isbn13Of(book.values.isbn));
  const [useCover, setUseCover] = useState(true);
  const coverKept = cover?.status === "FOUND" && useCover;
  const keepCover = (use: boolean) => {
    setUseCover(use);
    setErrors(({ photos: _photos, ...rest }) => rest);
  };

  const change = (patch: Partial<CopyValues>) => {
    setValues((current) => ({ ...current, ...patch }));
    // An error stays until its field changes.
    setErrors((current) => {
      const next = { ...current };
      for (const field of Object.keys(patch)) delete next[field as keyof CopyErrors];
      return next;
    });
  };

  const startAgain = () => {
    book.clear();
    other.reset(EMPTY_OTHER_TITLE);
    setValues(EMPTY_COPY);
    setErrors({});
    setUseCover(true);
    setRound((n) => n + 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  async function send(publish: boolean) {
    if (pending) return;
    setFormError(null);
    setServerTexts({});
    const photoError = checkPhotos(publish, photos, photosAvailable, coverKept, toc);
    const found: CopyErrors = { ...checkCopy(values), ...(photoError && { photos: photoError }) };
    const bookFound = checkBook(book.values);
    const otherFound = checkOtherTitle(other.values, book.values.language, book.values.title);
    if (Object.keys(found).length || Object.keys(bookFound).length || otherFound) {
      setErrors(found);
      book.setErrors(bookFound);
      other.setError(otherFound);
      setAttempt((n) => n + 1);
      return;
    }
    setPending(publish ? "publish" : "draft");
    const outcome = await trackLoading(
      createListing(
        { values: book.values, fromEditionId: book.fromEditionId },
        values,
        publish,
        fetch,
        photos.ids,
        photos.mainUploadId,
        coverKept,
        otherTitleBody(other.values, book.values.language),
        toc.uploadId,
      ),
    );
    setPending(null);
    if (outcome.ok) {
      const { listing } = outcome;
      if (listing.status === "PUBLISHED")
        toast.success(t("toasts.published", { title: listing.book.title }), {
          action: { label: t("toasts.view"), onClick: () => router.push(listingHref(listing.book.slug, listing.id)) },
        });
      else toast.success(t("toasts.drafted", { title: listing.book.title }));
      startAgain();
      return;
    }
    if (outcome.signedOut) {
      router.refresh();
      return;
    }
    setErrors(outcome.fields);
    setServerTexts(copyRefusalTexts(outcome.refusals, (refusal) => validationText(tAll, refusal)));
    book.setErrors(outcome.book ?? {});
    book.setIsbnOther(outcome.isbnOther ?? null);
    other.setError(outcome.otherTitle);
    setAttempt((n) => n + 1);
    setFormError(outcome.form ?? null);
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void send(true);
  };

  return (
    <div>
      <header className="mb-8 desktop:mb-12">
        <p className="text-[13px] text-muted">
          <Link href={routes.sellerBooks} className={cn("rounded-sm text-muted underline-offset-4 hover:underline", focusRing)}>
            {t("crumb")}
          </Link>{" "}
          · {t("crumbHere")}
        </p>
        <h1 className="mt-1.5 font-serif text-[40px] leading-[1.02] font-normal tracking-[-0.01em] text-ink desktop:text-[56px]">{t("title")}</h1>
      </header>
      <div className="grid grid-cols-1 items-start gap-7 wide:grid-cols-[minmax(0,1.45fr)_minmax(0,0.95fr)] wide:gap-12">
        <form noValidate onSubmit={onSubmit} aria-describedby={formError ? `${id}-form-error` : undefined}>
          <Section number="01" title={t("book.title")} aside={isEmptyBook(book.values) ? null : <ClearBook onClear={book.clear} />}>
            <BookFields
              key={`book-${round}`}
              id={`${id}-book`}
              values={book.values}
              errors={book.errors}
              attempt={attempt}
              filled={book.filled}
              isbnOther={book.isbnOther}
              onChange={book.change}
              onPick={book.pick}
              onNotApproved={notApproved}
              afterTitle={
                <OtherTitleField
                  key={`other-${round}`}
                  id={`${id}-other-title`}
                  values={other.values}
                  bookLanguage={book.values.language}
                  editionId={book.fromEditionId}
                  error={other.error}
                  attempt={attempt}
                  onChange={other.change}
                />
              }
            />
          </Section>
          <Section number="02" title={t("copy.title")}>
            <CopyFields id={`${id}-copy`} values={values} errors={errors} errorTexts={serverTexts} attempt={attempt} onChange={change} editionId={book.fromEditionId} />
          </Section>
          <Section number="03" title={t("photos")}>
            <ListingPhotos
              key={`photos-${round}`}
              id={`${id}-photos`}
              available={photosAvailable}
              onChange={photosChanged}
              error={errors.photos ? t(`errors.${errors.photos}`) : undefined}
              attempt={attempt}
              cover={{
                box: <EditionCover id={`${id}-cover`} lookup={cover} use={useCover} onUse={keepCover} />,
                shown: cover?.status === "FOUND",
                kept: coverKept,
              }}
              reserved={toc.uploadId || toc.busy || toc.failed ? 1 : 0}
            />
            {photosAvailable ? (
              <TableOfContentsPhoto
                key={`toc-${round}`}
                id={`${id}-toc`}
                room={PHOTO_RULES.max - photos.ids.length - (photos.busy ? 1 : 0) - (coverKept ? 1 : 0)}
                onChange={tocChanged}
              />
            ) : null}
          </Section>
          <Section
            number="04"
            title={t("delivery.title")}
            aside={<span className="inline-flex h-6.5 items-center rounded-full bg-mist px-2.5 font-sans text-[12px] font-semibold text-ink-2">{t("delivery.soon")}</span>}
          >
            <p className="mt-3 max-w-[560px] text-[14.5px] text-ink-2">{t("delivery.description")}</p>
          </Section>
          {formError ? (
            <p key={attempt} id={`${id}-form-error`} role="alert" className="mb-4 text-[14px] text-danger">
              {t(`formErrors.${formError}`)}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button
              type="submit"
              disabled={pending !== null}
              aria-busy={pending === "publish" || undefined}
              className={cn("h-14 rounded-full px-7 text-base", "max-desktop:w-full")}
            >
              {pending === "publish" ? t("sending") : t("publish")}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending !== null}
              aria-busy={pending === "draft" || undefined}
              onClick={() => void send(false)}
              className={cn("h-14 rounded-full border-line-strong bg-transparent px-7 text-base", "max-desktop:w-full")}
            >
              {pending === "draft" ? t("sending") : t("draft")}
            </Button>
          </div>
        </form>
        <aside aria-label={t("preview.title")} className="wide:sticky wide:top-28">
          <ListingPreview
            edition={previewOf(book.values)}
            condition={values.condition}
            priceXaf={readPrice(values.price)}
            shopName={shopName}
            photoUrl={photos.main ?? (coverKept ? cover.url : null)}
            photoIsCover={!photos.main && coverKept}
          />
        </aside>
      </div>
    </div>
  );
}
