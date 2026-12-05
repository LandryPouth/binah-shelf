"use client";

import type { MyListing, SellerEdition } from "@binah/openapi-client";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useCallback, useId, useState } from "react";
import { toast } from "sonner";
import { actionsOf, deleteListing, type EditFailure, type EditOutcome, publishListing, saveListing, valuesOf, withdrawListing } from "@/lib/my-books";
import { routes } from "@/lib/navigation";
import { type CopyErrors, type CopyValues, checkCopy, checkPhotos, readPrice } from "@/lib/seller-listings";
import { CopyFields } from "./copy-fields";
import { EditionPicker, EditionRow, PendingBadge } from "./edition-picker";
import { ListingPhotos, type PhotosState } from "./listing-photos";
import { ListingPreview } from "./listing-preview";
import { Section } from "./listing-form";

/** The copy's edition as « Quel livre ? » shows it. */
const editionOf = (listing: MyListing): SellerEdition => ({
  id: listing.edition.id,
  workId: "",
  title: listing.book.title,
  author: listing.book.author,
  publisher: listing.edition.publisher,
  format: listing.edition.format,
  publishedYear: listing.edition.publishedYear,
  isbn: listing.edition.isbn,
  status: listing.edition.status === "APPROVED" ? "APPROVED" : "PENDING_REVIEW",
});

type Busy = "save" | "publish" | "withdraw" | "remove";

/**
 * The edit view of one copy (story 04-06): the form of « Ajouter un livre » (04-02) in edit mode.
 * Section 01 lets a draft pick another book (a refused reference's draft must); a copy once
 * published keeps its book. Section 02 is the copy, its quantity only read (epic 05 corrects
 * stock), with the other shops' price range under the price. Section 03 its photos. Then, by
 * state: « Enregistrer », « Publier sur ma vitrine » (a draft) or « Remettre en ligne » (a
 * withdrawn copy), « Retirer de la vente » (confirmed in an AlertOverlay), « Supprimer le
 * brouillon » (a draft never published, confirmed), « Supprimer ce livre » (a refused
 * reference's copy, said how to propose it again: D1, 05/12). Each saves the fields first
 * (« Retirer » only when they changed, review P3-5); done, back to « Mes livres ». A conflict (the
 * copy changed meanwhile) refreshes the page, so it shows the copy as it now is (review P3-4).
 * The rules are said before sending; the API decides.
 */
export function ListingEditor({ listing, shopName, photosAvailable = true }: { listing: MyListing; shopName: string; photosAvailable?: boolean }) {
  const t = useTranslations("myBooks");
  const tForm = useTranslations("listingForm");
  const router = useRouter();
  const id = useId();
  const actions = actionsOf(listing);
  // A refused reference is no longer a book to sell: the seller picks another.
  const [edition, setEdition] = useState<SellerEdition | null>(listing.state === "REFUSED" ? null : editionOf(listing));
  const [values, setValues] = useState<CopyValues>(() => valuesOf(listing));
  const [errors, setErrors] = useState<CopyErrors>({});
  const [formError, setFormError] = useState<EditFailure | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [confirm, setConfirm] = useState<"withdraw" | "remove" | null>(null);
  const [photos, setPhotos] = useState<PhotosState>({ ids: listing.photos.map((photo) => photo.id), busy: false, failed: false, main: listing.photos[0]?.url ?? null });
  const photosChanged = useCallback((next: PhotosState) => {
    setPhotos(next);
    setErrors(({ photos: _photos, ...rest }) => rest);
  }, []);
  const title = listing.book.title;

  const change = (patch: Partial<CopyValues>) => {
    setValues((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const field of Object.keys(patch)) delete next[field as keyof CopyErrors];
      if ("condition" in patch) delete next.description;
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
    setFormError(outcome.form ?? null);
    setAttempt((n) => n + 1);
    if (outcome.form === "editionGone" || outcome.form === "refused") setEdition(null);
    // « La page est à jour » : the copy's state and buttons are read again.
    if (outcome.form === "conflict") router.refresh();
  }

  /** Whether the form holds anything not saved yet: what « Retirer » saves first. */
  function dirty(): boolean {
    const saved = valuesOf(listing);
    const changed = (Object.keys(saved) as Array<keyof CopyValues>).some((field) => values[field] !== saved[field]);
    const photoIds = listing.photos.map((photo) => photo.id);
    return changed || photos.ids.length !== photoIds.length || photos.ids.some((photoId, index) => photoId !== photoIds[index]);
  }

  function done(message: string) {
    toast.success(message);
    router.push(routes.sellerBooks);
    router.refresh();
  }

  /** The fields as typed, saved; `publish`: the photo rule of a publication is said first. */
  async function save(publish: boolean): Promise<boolean> {
    // No book picked: a save keeps the copy's own; a publication needs one (a refused reference's draft must pick another).
    const editionId = actions.changeEdition ? (edition?.id ?? (publish ? null : listing.edition.id)) : listing.edition.id;
    // A public copy keeps a photo; a draft or a withdrawn one may lose them (publishing asks again).
    const photoError = checkPhotos(publish || actions.withdraw, values.condition, photos, photosAvailable);
    const found: CopyErrors = { ...checkCopy(editionId, values), ...(photoError && { photos: photoError }) };
    if (Object.keys(found).length) {
      setErrors(found);
      setAttempt((n) => n + 1);
      return false;
    }
    const outcome = await saveListing(listing, editionId, values, photos.ids);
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
        const outcome = await publishListing(listing.id);
        if (!outcome.ok) return refused(outcome);
        done(outcome.listing?.state === "WAITING_REVIEW" ? t("editor.toasts.waiting", { title }) : t("editor.toasts.published", { title }));
      } else if (kind === "withdraw") {
        if (dirty() && !(await save(false))) return;
        const outcome = await withdrawListing(listing.id);
        if (!outcome.ok) return refused(outcome);
        done(t("editor.toasts.withdrawn", { title }));
      } else {
        const outcome = await deleteListing(listing.id);
        if (!outcome.ok) return refused(outcome);
        done(actions.remove === "removeRefused" ? t("editor.toasts.removedRefused", { title }) : t("editor.toasts.removed", { title }));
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
        <h1 className="mt-1.5 font-serif text-[40px] leading-[1.02] font-normal tracking-[-0.01em] text-ink desktop:text-[56px]">{title}</h1>
        <p data-slot="editor-state" className={cn("mt-2 text-[14px]", listing.state === "REFUSED" ? "text-accent-strong" : "text-ink-2")}>
          {listing.state === "REFUSED" && listing.refusalReason
            ? t("refusedBecause", { reason: listing.refusalReason })
            : t("editor.status", { state: t(`states.${listing.state}`) })}
        </p>
        {actions.remove === "removeRefused" ? (
          <p data-slot="editor-repropose" className="mt-1 text-[14px] text-ink-2">
            {t("editor.repropose")}
          </p>
        ) : null}
      </header>
      <div className="grid grid-cols-1 items-start gap-7 wide:grid-cols-[minmax(0,1.45fr)_minmax(0,0.95fr)] wide:gap-12">
        <form noValidate onSubmit={onSubmit} aria-describedby={formError ? `${id}-form-error` : undefined}>
          <Section number="01" title={actions.changeEdition ? tForm("edition.title") : t("editor.book")}>
            {actions.changeEdition ? (
              <EditionPicker
                id={`${id}-edition`}
                selected={edition}
                onSelect={(picked) => {
                  setEdition(picked);
                  setErrors(({ edition: _edition, ...rest }) => rest);
                }}
                error={errors.edition ? tForm(`errors.${errors.edition}`) : undefined}
                attempt={attempt}
                onNotApproved={() => setFormError("notApproved")}
              />
            ) : (
              <div className="mt-4">
                <div className="border-b border-line py-4">
                  <EditionRow edition={editionOf(listing)} aside={listing.state === "WAITING_REVIEW" ? <PendingBadge /> : undefined} />
                </div>
                <p className="mt-3 text-[13px] text-muted">{t("editor.bookLocked")}</p>
              </div>
            )}
          </Section>
          <Section number="02" title={tForm("copy.title")}>
            <CopyFields
              id={`${id}-copy`}
              values={values}
              errors={errors}
              attempt={attempt}
              onChange={change}
              editionId={edition?.id ?? null}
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
          <ListingPreview edition={edition ?? editionOf(listing)} condition={values.condition} priceXaf={readPrice(values.price)} shopName={shopName} photoUrl={photos.main} />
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
        title={actions.remove === "removeRefused" ? t("editor.removeConfirm.titleRefused") : t("editor.removeConfirm.title")}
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
