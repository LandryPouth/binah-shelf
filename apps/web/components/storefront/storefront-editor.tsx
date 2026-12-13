"use client";

import type { SellerStore } from "@binah/openapi-client";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { Link, useRouter } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { eyebrowClass } from "@/components/home/section-head";
import { useContactText } from "@/components/seller/contact-warning";
import { StoreCover } from "@/components/stores/storefront";
import { initialsOf } from "@/lib/initials";
import { changedFields, changesOf, publishStorefront, rebaseValues, type StorefrontValues, valuesOf } from "@/lib/seller-store";
import { routes } from "@/lib/navigation";
import { type Block, BLOCK_FIELDS, BlockEditor, type BlockEditorHandle, Editable } from "./block-editor";
import { useLeaveGuard } from "./use-leave-guard";

const sectionTitle = "font-serif text-[30px] leading-tight font-normal text-ink desktop:text-[40px]";
const rowTitle = "text-[15px] font-semibold text-ink";
const rowValue = "mt-0.5 block text-[13.5px] break-words text-muted";

/**
 * « Ma vitrine » (story 03-07, boards Vendeur-vitrine and Vendeur-vitrine-mobile): the shop as
 * its clients see it, each element changeable. « Publier les changements · N » writes them at once
 * (story 04-11, décidé par le propriétaire le 05/12/2026: nobody reviews a storefront change) and
 * the toast « Vitrine mise à jour » offers « Voir ma page ». The daily summary « Aujourd'hui, … » shows
 * its stock part (`today`, story 05-04); left out for lack of data: its parcels and readers' requests
 * (epics 07, 11), the banner and « Vos coups de cœur » (epic 04), the figures, the reviews,
 * the delivery line (epic 07).
 */
export function StorefrontEditor({
  store,
  greeting,
  cityNames,
  today,
}: {
  store: SellerStore;
  greeting: string;
  cityNames: Record<string, string>;
  /** « Aujourd'hui, … » under the title (story 05-04: the stock part), rendered by the page. */
  today?: ReactNode;
}) {
  const t = useTranslations("storefront");
  const locale = useLocale();
  const contactText = useContactText();
  const stores = useTranslations("stores");
  const router = useRouter();
  const [values, setValues] = useState<StorefrontValues>(() => valuesOf(store));
  const [editing, setEditing] = useState<Block | null>(null);
  /** The open editor's copy, applied or not: unapplied text counts as unsent too. */
  const [draft, setDraft] = useState<StorefrontValues | null>(null);
  const editor = useRef<BlockEditorHandle>(null);
  /** What the open editor last applied: read by the leave prompt, before the state has re-rendered. */
  const applied = useRef<StorefrontValues | null>(null);
  /** The shop as it is live: the page's, then each publish's answer. */
  const [live, setLive] = useState<SellerStore>(store);
  /** The page's shop last seen: a newer one (router.refresh, another tab's publish) resyncs `live` (review 1, P3-4). */
  const [seen, setSeen] = useState<SellerStore>(store);
  if (store !== seen) {
    setSeen(store);
    setLive(store);
    setValues((current) => rebaseValues(current, valuesOf(live), store));
  }
  const [publishing, setPublishing] = useState(false);
  const [leaving, setLeaving] = useState<string | null>(null);
  const changed = changedFields(live, values);
  const unsent = changedFields(live, draft ?? values);
  const isChanged = (block: Block) => BLOCK_FIELDS[block].some((field) => changed.includes(field));
  // Not `storeHref` (lib/stores.ts reads the server's API client): the same address.
  const page = `${routes.stores}/${encodeURIComponent(store.slug)}`;

  useLeaveGuard(unsent.length > 0 && !publishing, setLeaving);
  /** Read by the toast's « Voir ma page », clicked later: it goes through the leave prompt too (review 1, P3-7). */
  const unsentNow = useRef(0);
  useEffect(() => {
    unsentNow.current = unsent.length;
  });

  function closeEditor() {
    setEditing(null);
    setDraft(null);
  }

  function go(href: string) {
    if (href.startsWith("/")) router.push(href);
    else window.location.assign(href);
  }

  /** « Publier les changements »: online at once; then, from the leave prompt, where the seller was going. */
  async function publish(next: StorefrontValues = values, then: string | null = null) {
    if (publishing) return;
    setPublishing(true);
    let outcome: Awaited<ReturnType<typeof publishStorefront>>;
    try {
      outcome = await publishStorefront(changesOf(live, next), undefined, { locale });
    } finally {
      setPublishing(false);
    }
    if (outcome.ok) {
      const store = outcome.store;
      setLive(store);
      // Edits made while it was sent are kept (review 1, P2-1).
      setValues((current) => rebaseValues(current, next, store));
      toast.success(t("publish.done"), {
        action: { label: t("viewPage"), onClick: () => (unsentNow.current > 0 ? setLeaving(page) : go(page)) },
      });
      router.refresh();
      if (then) go(then);
      return;
    }
    if (outcome.error === "noStore") {
      // The shop is no longer the seller's: the page says where it stands.
      toast.info(t("publish.errors.noStore"));
      router.refresh();
      return;
    }
    // Story 14-02: a contact detail the API refused, said in the page's language.
    if (outcome.error === "contact") {
      toast.error(contactText(outcome.reason));
      return;
    }
    toast.error(t(`publish.errors.${outcome.error}`));
    // « Rien n'a changé »: the live shop moved meanwhile (another tab); the page brings it back (P3-4).
    if (outcome.error === "noChange") router.refresh();
  }

  const editable = (block: Block, children: React.ReactNode, className?: string) => (
    <Editable editLabel={t(`edit.${block}`)} changed={isChanged(block)} onOpen={() => setEditing(block)} className={className}>
      {children}
      {editing === block ? (
        <BlockEditor
          block={block}
          values={values}
          cityNames={cityNames}
          onApply={(next) => {
            applied.current = next;
            setValues(next);
            closeEditor();
          }}
          onClose={closeEditor}
          onDraft={setDraft}
          handle={editor}
        />
      ) : null}
    </Editable>
  );

  const place = stores("place", { district: values.district, city: cityNames[values.city] ?? values.city });
  const empty = <span className="text-muted italic">{t("empty")}</span>;

  return (
    <div data-slot="storefront" className="flex flex-col">
      <section aria-labelledby="storefront-title" className="pt-6 pb-8 desktop:pt-12 desktop:pb-10">
        <p className={eyebrowClass}>{greeting}</p>
        <h1 id="storefront-title" className="mt-4 max-w-[1100px] font-serif text-[clamp(34px,4.4vw,60px)] leading-[1.06] font-normal text-ink">
          {t("online")}{" "}
          <Link href={page} className="text-accent-strong underline decoration-2 underline-offset-[6px] hover:text-accent-deep">
            {t("viewPage")}
          </Link>
        </h1>
        {today}
      </section>

      <div className="glass sticky top-3 z-30 flex flex-wrap items-center justify-between gap-3 rounded-sheet px-4 py-3 desktop:top-[84px] desktop:rounded-full desktop:py-2 desktop:pr-2 desktop:pl-5">
        <p className="min-w-0 flex-[1_1_260px] text-[14px] text-ink">
          <b>{t("bar.label")}</b> · {t("bar.hint")}
        </p>
        <span className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="h-10 px-4 text-[13.5px]">
            <Link href={page}>{t("bar.asClient")}</Link>
          </Button>
          <Button
            type="button"
            variant="ink"
            className="h-10 px-4 text-[13.5px]"
            disabled={changed.length === 0 || publishing}
            aria-busy={publishing || undefined}
            onClick={() => void publish()}
          >
            {t("bar.publish", { count: changed.length })}
          </Button>
        </span>
      </div>

      <section aria-label={t("title")} className="pt-7">
        <StoreCover slug={store.slug} />
        {/* The avatar overlaps the cover (board: `.idrow`, -46 px); the editable texts start under it. */}
        <div className="relative z-[1] -mt-[34px] flex flex-wrap items-start gap-x-[22px] gap-y-10 px-1 desktop:-mt-[46px] desktop:px-[30px]">
          <span
            aria-hidden="true"
            className="inline-flex size-20 shrink-0 items-center justify-center rounded-full bg-sky font-serif text-[28px] text-ink ring-[6px] ring-paper desktop:size-[110px] desktop:text-[40px]"
          >
            {initialsOf(values.name)}
          </span>
          <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-10 pb-1.5 desktop:pt-[64px]">
            {editable(
              "name",
              <h2 className="font-serif text-[clamp(40px,5vw,72px)] leading-none font-normal break-words text-ink">{values.name}</h2>,
              "self-start",
            )}
            {editable(
              "place",
              <p className="text-[14.5px] text-ink-2">
                {values.activityType ? `${stores(`activityTypes.${values.activityType}`)} · ${place}` : place}
              </p>,
              "self-start",
            )}
            {editable("tagline", <p className="max-w-[620px] text-base break-words text-ink-2">{values.tagline || empty}</p>, "max-w-[620px]")}
          </div>
        </div>
      </section>

      <section className="grid gap-12 pt-14 pb-16 desktop:grid-cols-2 desktop:gap-14 desktop:pt-[60px] desktop:pb-[100px]">
        <div className="flex flex-col gap-12">
          {editable(
            "about",
            <div>
              <h2 className={sectionTitle}>{t("about")}</h2>
              <p className="mt-3.5 text-base break-words whitespace-pre-line text-ink-2">{values.about || <span className="text-muted">{t("aboutEmpty")}</span>}</p>
            </div>,
          )}
          {editable(
            "specialities",
            <div>
              <p className="text-[13px] text-muted">{t("fields.specialities")}</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {values.specialities.map((speciality) => (
                  <li key={speciality} className="inline-flex h-9 items-center rounded-full border border-line bg-surface px-3.5 text-[13.5px] text-ink-2">
                    {stores(`specialities.${speciality}`)}
                  </li>
                ))}
              </ul>
            </div>,
          )}
        </div>
        <div>
          <h2 className="font-serif text-[26px] leading-tight font-normal text-ink desktop:text-[30px]">{t("practical")}</h2>
          <div className="mt-3.5 flex flex-col gap-10 border-t-2 border-ink pt-10">
            {editable(
              "address",
              <p>
                <span className={rowTitle}>{t("address")}</span>
                <span className={rowValue}>{values.address || empty}</span>
              </p>,
            )}
            {editable(
              "hours",
              <p>
                <span className={rowTitle}>{t("hours")}</span>
                <span className={rowValue}>{values.hours || empty}</span>
              </p>,
            )}
          </div>
        </div>
      </section>

      <AlertOverlay
        open={leaving !== null}
        onOpenChange={(open) => !open && setLeaving(null)}
        title={t("leave.title", { count: unsent.length })}
        description={t("leave.description")}
        cancelLabel={t("leave.close")}
        alternative={{
          label: t("leave.drop"),
          onSelect: () => {
            const href = leaving;
            setLeaving(null);
            setValues(valuesOf(live));
            closeEditor();
            if (href) go(href);
          },
        }}
        confirmLabel={t("leave.publish")}
        onConfirm={() => {
          const href = leaving;
          setLeaving(null);
          // Text typed but not applied: applied first, or the editor shows what is wrong and nothing leaves.
          applied.current = null;
          if (editing && !(editor.current?.apply() ?? true)) return;
          void publish(applied.current ?? values, href);
        }}
      />
    </div>
  );
}
