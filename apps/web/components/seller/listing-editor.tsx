"use client";

import type { MyListing } from "@binah/openapi-client";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link, useRouter } from "@/i18n/navigation";
import { isbn13Of } from "@binah/shared";
import { useTrackLoading } from "@/lib/loading";
import { useTranslations } from "next-intl";
import { type FormEvent, useCallback, useId, useState } from "react";
import { toast } from "sonner";
import { checkBook, sameBook } from "@/lib/book-fields";
import { actionsOf, bookValuesOf, deleteListing, type EditFailure, type EditOutcome, publishListing, saveListing, valuesOf, withdrawListing } from "@/lib/my-books";
import { routes } from "@/lib/navigation";
import { type CopyErrors, type CopyField, type CopyValues, checkCopy, checkPhotos, copyRefusalTexts, readPrice } from "@/lib/seller-listings";
import { validationText } from "@/lib/api-errors";
import { BookFields } from "./book-fields";
import { CopyFields } from "./copy-fields";
import { EditionCover, useEditionCover } from "./edition-cover";
import { ListingPhotos, type PhotosState } from "./listing-photos";
import { ListingPreview } from "./listing-preview";
import { ClearBook, previewOf, Section, useBookState, useOtherTitleState } from "./listing-form";
import { OtherTitleField } from "./other-title-field";
import { checkOtherTitle, otherTitleBody, otherTitleValuesOf, sameOtherTitle } from "@/lib/other-title";

type Busy = "save" | "publish" | "withdraw" | "remove";

/**
 * The edit view of one copy (story 04-06), « Modifier le livre »: the one form of « Ajouter un
 * livre » (story 04-07) filled with the copy. Section 01 « Le livre » for every status (A3,
 * décidé par le propriétaire le 05/12/2026): a change goes with the save and may move the copy to
 * another work or edition, keeping its id. Section 02 is the copy, its quantity only read (epic 05 corrects
 * stock), with the other shops' price range under the price. Section 03 its photos. Then, by
 * state: « Enregistrer », « Publier sur ma vitrine » (a draft) or « Remettre en ligne » (a
 * withdrawn copy), « Retirer de la vente » (confirmed in an AlertOverlay), « Supprimer le
 * brouillon » (a draft never published, confirmed). Each saves the fields first
 * (« Retirer » only when they changed, review P3-5); done, back to « Mes livres ». A conflict (the
 * copy changed meanwhile) refreshes the page, so it shows the copy as it now is (review P3-4).
 * The rules are said before sending; the API decides.
 */
export function ListingEditor({ listing, shopName, photosAvailable = true }: { listing: MyListing; shopName: string; photosAvailable?: boolean }) {
  const t = useTranslations("myBooks");
  const tForm = useTranslations("listingForm");
  const router = useRouter();
  const trackLoading = useTrackLoading();
  const id = useId();
  const actions = actionsOf(listing);
  const [saved] = useState(() => bookValuesOf(listing));
  const book = useBookState(saved, listing.edition.id);
  const other = useOtherTitleState(otherTitleValuesOf(listing.otherTitle));
  const [values, setValues] = useState<CopyValues>(() => valuesOf(listing));
  const [errors, setErrors] = useState<CopyErrors>({});
  // A server refusal's sentence per field, in the page's language (story 12-02): shown while its error stands.
  const [serverTexts, setServerTexts] = useState<Partial<Record<CopyField, string>>>({});
  const tAll = useTranslations();
  const [formError, setFormError] = useState<EditFailure | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [confirm, setConfirm] = useState<"withdraw" | "remove" | null>(null);
  const [photos, setPhotos] = useState<PhotosState>({
    ids: listing.photos.map((photo) => photo.id),
    busy: false,
    failed: false,
    main: (listing.photos.find((photo) => photo.isMain) ?? listing.photos[0])?.url ?? null,
    mainUploadId: listing.photos.find((photo) => photo.isMain)?.id ?? null,
  });
  const photosChanged = useCallback((next: PhotosState) => {
    setPhotos(next);
    setErrors(({ photos: _photos, ...rest }) => rest);
  }, []);
  const title = listing.book.title;
  // Story 15-01: the edition's cover for the ISBN, kept as the copy saved it (checked for a copy that never chose).
  const cover = useEditionCover(isbn13Of(book.values.isbn));
  const [useCover, setUseCover] = useState(listing.useEditionCover || listing.photos.length === 0);
  const coverKept = cover?.status === "FOUND" && useCover;
  // What the save sends: the box once a cover is known; the copy's own choice while none is (asking, or the source down).
  const coverSent = cover?.status === "FOUND" ? useCover : cover?.status === "NONE" ? false : listing.useEditionCover;
  const keepCover = (use: boolean) => {
    setUseCover(use);
    setErrors(({ photos: _photos, ...rest }) => rest);
  };

  const change = (patch: Partial<CopyValues>) => {
    setValues((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const field of Object.keys(patch)) delete next[field as keyof CopyErrors];
      return next;
    });
  };

  /** A refusal: its fields, or a line under the buttons; a session gone reloads the page (sign-in). */
  function refused(outcome: Extract<EditOutcome, { ok: false }>) {
    if (outcome.signedOut) {
      router.refresh();
      return;
    }
    setErrors(outcome.fields);
    setServerTexts(copyRefusalTexts(outcome.refusals, (refusal) => validationText(tAll, refusal)));
    book.setErrors(outcome.book ?? {});
    book.setIsbnOther(outcome.isbnOther ?? null);
    other.setError(outcome.otherTitle);
    setFormError(outcome.form ?? null);
    setAttempt((n) => n + 1);
    // « La page est à jour » : the copy's state and buttons are read again (a copy whose stock was corrected loses « Supprimer », story 05-01).
    if (outcome.form === "conflict" || outcome.form === "stockHistory") router.refresh();
  }

  /** Whether the form holds anything not saved yet: what « Retirer » saves first. */
  function dirty(): boolean {
    const savedCopy = valuesOf(listing);
    const changed = (Object.keys(savedCopy) as Array<keyof CopyValues>).some((field) => values[field] !== savedCopy[field]);
    const photoIds = listing.photos.map((photo) => photo.id);
    const savedMain = listing.photos.find((photo) => photo.isMain)?.id ?? null;
    return changed || !sameBook(book.values, saved) || coverSent !== listing.useEditionCover || !sameOtherTitle(other.values, listing.otherTitle, book.values.language) || photos.ids.length !== photoIds.length || photos.ids.some((photoId, index) => photoId !== photoIds[index]) || photos.mainUploadId !== savedMain;
  }

  function done(message: string) {
    toast.success(message);
    router.push(routes.sellerBooks);
    router.refresh();
  }

  /** The fields as typed, saved; `publish`: the photo rule of a publication is said first. */
  async function save(publish: boolean): Promise<boolean> {
    // A public copy keeps a photo; a draft or a withdrawn one may lose them (publishing asks again).
    const photoError = checkPhotos(publish || actions.withdraw, photos, photosAvailable, coverKept);
    const found: CopyErrors = { ...checkCopy(values), ...(photoError && { photos: photoError }) };
    const bookFound = checkBook(book.values);
    const otherFound = checkOtherTitle(other.values, book.values.language, book.values.title);
    if (Object.keys(found).length || Object.keys(bookFound).length || otherFound) {
      setErrors(found);
      setServerTexts({});
      book.setErrors(bookFound);
      other.setError(otherFound);
      setAttempt((n) => n + 1);
      return false;
    }
    // « Le livre » goes when it changed.
    const changedBook = !sameBook(book.values, saved) ? { values: book.values, fromEditionId: book.fromEditionId } : null;
    // The other title goes when it changed, or with a book that changed (the API lets the old book's go): null takes it away (story 15-03).
    const otherTitle = changedBook || !sameOtherTitle(other.values, listing.otherTitle, book.values.language) ? otherTitleBody(other.values, book.values.language) : undefined;
    const outcome = await trackLoading(saveListing(listing, changedBook, values, photos.ids, fetch, photos.mainUploadId, coverSent, otherTitle));
    if (!outcome.ok) refused(outcome);
    return outcome.ok;
  }

  async function run(kind: Busy) {
    if (busy) return;
    setFormError(null);
    setBusy(kind);
    try {
      if (kind === "save") {
        if (await save(false)) done(t("editor.toasts.saved", { title }));
      } else if (kind === "publish") {
        if (!(await save(true))) return;
        const outcome = await trackLoading(publishListing(listing.id));
        if (!outcome.ok) return refused(outcome);
        done(t("editor.toasts.published", { title }));
      } else if (kind === "withdraw") {
        if (dirty() && !(await save(false))) return;
        const outcome = await trackLoading(withdrawListing(listing.id));
        if (!outcome.ok) return refused(outcome);
        done(t("editor.toasts.withdrawn", { title }));
      } else {
        const outcome = await trackLoading(deleteListing(listing.id));
        if (!outcome.ok) return refused(outcome);
        done(t("editor.toasts.removed", { title }));
      }
    } finally {
      setBusy(null);
    }
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run("save");
  };

  return (
    <div>
      <header className="mb-8 desktop:mb-12">
        <p className="text-[13px] text-muted">
          <Link href={routes.sellerBooks} className={cn("rounded-sm text-muted underline-offset-4 hover:underline", focusRing)}>
            {tForm("crumb")}
          </Link>{" "}
          · {t("editor.crumbHere")}
        </p>
        <h1 className="mt-1.5 font-serif text-[40px] leading-[1.02] font-normal tracking-[-0.01em] text-ink desktop:text-[56px]">{t("editor.title")}</h1>
        <p data-slot="editor-state" className="mt-2 text-[14px] text-ink-2">
          {t("editor.status", { state: t(`states.${listing.state}`) })}
        </p>
      </header>
      <div className="grid grid-cols-1 items-start gap-7 wide:grid-cols-[minmax(0,1.45fr)_minmax(0,0.95fr)] wide:gap-12">
        <form noValidate onSubmit={onSubmit} aria-describedby={formError ? `${id}-form-error` : undefined}>
          <Section number="01" title={tForm("book.title")} aside={<ClearBook onClear={book.clear} />}>
            <BookFields
              id={`${id}-book`}
              values={book.values}
              errors={book.errors}
              attempt={attempt}
              filled={book.filled}
              isbnOther={book.isbnOther}
              onChange={book.change}
              onPick={book.pick}
              onNotApproved={() => setFormError("notApproved")}
              afterTitle={
                <OtherTitleField
                  id={`${id}-other-title`}
                  values={other.values}
                  bookLanguage={book.values.language}
                  editionId={sameBook(book.values, saved) ? listing.edition.id : book.fromEditionId}
                  error={other.error}
                  attempt={attempt}
                  note={listing.state === "WITHDRAWN" && !listing.otherTitle ? tForm("otherTitle.afterWithdrawal") : undefined}
                  onChange={other.change}
                />
              }
            />
          </Section>
          <Section number="02" title={tForm("copy.title")}>
            <CopyFields
              id={`${id}-copy`}
              values={values}
              errors={errors}
              errorTexts={serverTexts}
              attempt={attempt}
              onChange={change}
              editionId={book.fromEditionId}
              quantityLocked
            />
          </Section>
          <Section number="03" title={tForm("photos")}>
            <ListingPhotos
              id={`${id}-photos`}
              available={photosAvailable}
              initial={listing.photos}
              onChange={photosChanged}
              error={errors.photos ? tForm(`errors.${errors.photos}`) : undefined}
              attempt={attempt}
              cover={{
                box: <EditionCover id={`${id}-cover`} lookup={cover} use={useCover} onUse={keepCover} />,
                shown: cover?.status === "FOUND",
                kept: coverKept,
              }}
            />
          </Section>
          {formError ? (
            <p key={attempt} id={`${id}-form-error`} role="alert" className="mb-4 text-[14px] text-danger">
              {t(`editor.formErrors.${formError}`)}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            {actions.publish ? (
              <Button
                type="button"
                disabled={busy !== null}
                aria-busy={busy === "publish" || undefined}
                onClick={() => void run("publish")}
                className="h-14 rounded-full px-7 text-base max-desktop:w-full"
              >
                {busy === "publish" ? tForm("sending") : t(`editor.${actions.publish}`)}
              </Button>
            ) : null}
            <Button
              type="submit"
              variant={actions.publish ? "outline" : "default"}
              disabled={busy !== null}
              aria-busy={busy === "save" || undefined}
              className={cn("h-14 rounded-full px-7 text-base max-desktop:w-full", actions.publish && "border-line-strong bg-transparent")}
            >
              {busy === "save" ? t("editor.saving") : t("editor.save")}
            </Button>
            {actions.withdraw ? (
              <Button
                type="button"
                variant="outline"
                disabled={busy !== null}
                aria-busy={busy === "withdraw" || undefined}
                onClick={() => setConfirm("withdraw")}
                className="h-14 rounded-full border-line-strong bg-transparent px-7 text-base max-desktop:w-full"
              >
                {t("editor.withdraw")}
              </Button>
            ) : null}
            {actions.remove ? (
              <Button
                type="button"
                variant="outline"
                disabled={busy !== null}
                aria-busy={busy === "remove" || undefined}
                onClick={() => setConfirm("remove")}
                className="h-14 rounded-full border-line-strong bg-transparent px-7 text-base text-danger max-desktop:w-full"
              >
                {t(`editor.${actions.remove}`)}
              </Button>
            ) : null}
          </div>
        </form>
        <aside aria-label={tForm("preview.title")} className="wide:sticky wide:top-28">
          <ListingPreview edition={previewOf(book.values)} condition={values.condition} priceXaf={readPrice(values.price)} shopName={shopName} photoUrl={photos.main ?? (coverKept ? cover.url : null)} photoIsCover={!photos.main && coverKept} />
        </aside>
      </div>

      <AlertOverlay
        open={confirm === "withdraw"}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={t("editor.withdrawConfirm.title", { title })}
        description={t("editor.withdrawConfirm.description")}
        cancelLabel={t("editor.withdrawConfirm.cancel")}
        confirmLabel={t("editor.withdrawConfirm.confirm")}
        onConfirm={() => {
          setConfirm(null);
          void run("withdraw");
        }}
      />
      <AlertOverlay
        open={confirm === "remove"}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={t("editor.removeConfirm.title")}
        description={t("editor.removeConfirm.description", { title })}
        cancelLabel={t("editor.removeConfirm.cancel")}
        confirmLabel={t("editor.removeConfirm.confirm")}
        destructive
        onConfirm={() => {
          setConfirm(null);
          void run("remove");
        }}
      />
    </div>
  );
}
