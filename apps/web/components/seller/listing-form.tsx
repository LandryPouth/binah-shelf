"use client";

import type { SellerEdition } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, type ReactNode, useCallback, useId, useState } from "react";
import { toast } from "sonner";
import { listingHref } from "@/lib/search";
import { type CopyErrors, type CopyValues, checkCopy, checkPhotos, createListing, EMPTY_COPY, readPrice } from "@/lib/seller-listings";
import { CopyFields } from "./copy-fields";
import { EditionPicker } from "./edition-picker";
import { ListingPhotos, type PhotosState } from "./listing-photos";
import { ListingPreview } from "./listing-preview";

/** A numbered section of the board (`.blk`): a 2 px ink rule, its number in mono blue, a serif title. */
function Section({ number, title, aside, children }: { number: string; title: string; aside?: ReactNode; children: ReactNode }) {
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

type FormError = "notApproved" | "editionGone" | "rateLimited" | "failed";

/**
 * « Ajouter un livre » (story 04-02, boards Vendeur-ajout and Vendeur-ajout-mobile): 01 « Quel
 * livre ? », 02 « Votre exemplaire », 04 « Remise » « à venir » (epic 07), then « Publier sur ma
 * vitrine » or « Garder en brouillon », beside « Ce que verront les lecteurs » (below the form on
 * a phone, as on the board). Section 03 « Photos de l'exemplaire » is story 04-03's
 * (`ListingPhotos`; `photosAvailable` false when the API has no Cloudinary).
 * The rules are said before sending; the API decides. A send in flight disables both buttons (a
 * double tap is one copy). Published: a toast with the link to its page; a draft: a toast. Then
 * the form starts again for the next book.
 */
export function ListingForm({ shopName, photosAvailable = true }: { shopName: string; photosAvailable?: boolean }) {
  const t = useTranslations("listingForm");
  const router = useRouter();
  const id = useId();
  const [edition, setEdition] = useState<SellerEdition | null>(null);
  const [values, setValues] = useState<CopyValues>(EMPTY_COPY);
  const [errors, setErrors] = useState<CopyErrors>({});
  const [formError, setFormError] = useState<FormError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<"publish" | "draft" | null>(null);
  const [round, setRound] = useState(0);
  const [photos, setPhotos] = useState<PhotosState>({ ids: [], busy: false, failed: false, main: null });
  const photosChanged = useCallback((next: PhotosState) => {
    setPhotos(next);
    setErrors(({ photos: _photos, ...rest }) => rest);
  }, []);

  const change = (patch: Partial<CopyValues>) => {
    setValues((current) => ({ ...current, ...patch }));
    // An error stays until its field changes.
    setErrors((current) => {
      const next = { ...current };
      for (const field of Object.keys(patch)) delete next[field as keyof CopyErrors];
      if ("condition" in patch) delete next.description;
      return next;
    });
  };
  const pick = (picked: SellerEdition | null) => {
    setEdition(picked);
    setErrors(({ edition: _edition, ...rest }) => rest);
    if (formError === "editionGone") setFormError(null);
  };
  const notApproved = useCallback(() => setFormError("notApproved"), []);

  async function send(publish: boolean) {
    if (pending) return;
    setFormError(null);
    const photoError = checkPhotos(publish, values.condition, photos, photosAvailable);
    const found: CopyErrors = { ...checkCopy(edition?.id ?? null, values), ...(photoError && { photos: photoError }) };
    if (!edition || Object.keys(found).length) {
      setErrors(found);
      setAttempt((n) => n + 1);
      return;
    }
    setPending(publish ? "publish" : "draft");
    const outcome = await createListing(edition.id, values, publish, fetch, photos.ids);
    setPending(null);
    if (outcome.ok) {
      const { listing } = outcome;
      if (listing.status === "PUBLISHED")
        toast.success(t("toasts.published", { title: listing.book.title }), {
          action: { label: t("toasts.view"), onClick: () => router.push(listingHref(listing.book.slug, listing.id)) },
        });
      else toast.success(t("toasts.drafted", { title: listing.book.title }));
      setEdition(null);
      setValues(EMPTY_COPY);
      setErrors({});
      setRound((n) => n + 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (outcome.signedOut) {
      router.refresh();
      return;
    }
    setErrors(outcome.fields);
    setAttempt((n) => n + 1);
    if (outcome.form === "editionGone") setEdition(null);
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
          {t("crumb")} · {t("crumbHere")}
        </p>
        <h1 className="mt-1.5 font-serif text-[40px] leading-[1.02] font-normal tracking-[-0.01em] text-ink desktop:text-[56px]">{t("title")}</h1>
      </header>
      <div className="grid grid-cols-1 items-start gap-7 wide:grid-cols-[minmax(0,1.45fr)_minmax(0,0.95fr)] wide:gap-12">
        <form noValidate onSubmit={onSubmit} aria-describedby={formError ? `${id}-form-error` : undefined}>
          <Section number="01" title={t("edition.title")}>
            <EditionPicker
              key={`edition-${round}`}
              id={`${id}-edition`}
              selected={edition}
              onSelect={pick}
              error={errors.edition ? t(`errors.${errors.edition}`) : undefined}
              attempt={attempt}
              onNotApproved={notApproved}
            />
          </Section>
          <Section number="02" title={t("copy.title")}>
            <CopyFields id={`${id}-copy`} values={values} errors={errors} attempt={attempt} onChange={change} />
          </Section>
          <Section number="03" title={t("photos")}>
            <ListingPhotos
              key={`photos-${round}`}
              id={`${id}-photos`}
              available={photosAvailable}
              onChange={photosChanged}
              error={errors.photos ? t(`errors.${errors.photos}`) : undefined}
              attempt={attempt}
            />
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
          <ListingPreview edition={edition} condition={values.condition} priceXaf={readPrice(values.price)} shopName={shopName} photoUrl={photos.main} />
        </aside>
      </div>
    </div>
  );
}
