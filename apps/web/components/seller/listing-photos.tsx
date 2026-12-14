"use client";

import { PHOTO_RULES } from "@binah/shared";
import { Badge } from "@binah/ui/components/badge";
import { Button } from "@binah/ui/components/button";
import { Input } from "@binah/ui/components/input";
import { Toggle } from "@binah/ui/components/toggle";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { type ChangeEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { discardPhoto, PHOTO_ACCEPT, type PhotoError, uploadPhoto } from "@/lib/photo-upload";

/**
 * What the form needs of the photos: the ready ones in order, whether one is still on its way or
 * failed (both stop the send), the seller's « Photo principale » (story 15-02: `mainUploadId`, null
 * for no choice) and the main one's preview as readers will see it: the chosen one, else the first ready one.
 */
export type PhotosState = { ids: string[]; busy: boolean; failed: boolean; main: string | null; mainUploadId: string | null };

type Item = {
  key: string;
  /** None for a photo the copy already has (the edit view, story 04-06). */
  file?: File;
  /** A local preview (object URL): the seller sees the photo before Cloudinary has it; an attached photo's own URL. */
  preview: string;
  /** Already on the copy (story 04-06): removing it only leaves the list, the save discards it. */
  attached?: boolean;
  status: "uploading" | "ready" | "failed";
  progress: number;
  uploadId?: string;
  error?: PhotoError;
};

/** The four guided places of the board, then free ones up to six. */
const GUIDES = 4;
/** The progress said to screen readers: when it starts, half way, done (not every percent). */
const spokenStep = (progress: number) => (progress >= 1 ? 100 : progress >= 0.5 ? 50 : 0);
/** An error that sending again cannot fix. */
const FINAL: PhotoError[] = ["type", "large", "notApproved", "unavailable"];

const roundButton = cn(
  "inline-flex size-11 items-center justify-center rounded-full text-[17px] leading-none text-paper glass-dark disabled:opacity-40",
  focusRing,
);

/**
 * Section 03 « Photos de l'exemplaire » (story 04-03, boards Vendeur-ajout and Vendeur-ajout-mobile):
 * four guided places (Couverture, Dos, Défaut, + Tranche) with the dashed framing guide, then free
 * ones up to six; each photo goes straight to Cloudinary as soon as it is picked, with its progress
 * or why it failed; reorder, remove, and « Photo principale » (story 15-02): one photo at a time,
 * with the « Principale » badge; with no choice, the first wears it muted, as the fallback. Order and
 * choice are independent: moving a photo never changes which one is main; removing the main one clears it. The picker offers the phone's
 * camera (no `capture`: the gallery stays offered too). A file the API would refuse is said before
 * sending; the API decides. The board's « Peu importe le fond : Binah Shelf l'harmonise » and
 * « on l'a éclaircie automatiquement » are not said: nothing does it (decided by the human on 02/12/2026).
 * In the edit view (story 04-06) it starts from the copy's photos (`initial`); one removed there
 * is discarded by the save, not at once.
 * Story 15-01: the edition's cover (`cover.box`) comes first when one was found; kept
 * (`cover.kept`), it is one of the 6 pictures, so 5 photos at most, and « Ajouter une photo » stops there.
 */
export function ListingPhotos({
  id,
  available,
  onChange,
  error,
  attempt,
  initial = [],
  cover,
  reserved = 0,
}: {
  id: string;
  available: boolean;
  onChange: (state: PhotosState) => void;
  error?: string;
  attempt: number;
  /** The copy's photos in order (`MyListing.photos`), the seller's main one marked `isMain`. */
  initial?: Array<{ id: string; url: string; isMain?: boolean }>;
  /** The edition's cover box (story 15-01): `shown` when a cover was found, `kept` when the seller keeps it. */
  cover?: { box: ReactNode; shown: boolean; kept: boolean };
  /** Pictures taken elsewhere: the table-of-contents photo (story 11-05), one of the 6. */
  reserved?: number;
}) {
  const t = useTranslations("listingPhotos");
  const [items, setItems] = useState<Item[]>(() =>
    initial.map((photo) => ({ key: photo.id, preview: photo.url, attached: true, status: "ready", progress: 1, uploadId: photo.id })),
  );
  /** The chosen main photo's key (an attached photo's key is its upload id); null: no choice, the first is main. */
  const [mainKey, setMainKey] = useState<string | null>(() => initial.find((photo) => photo.isMain)?.id ?? null);
  const [full, setFull] = useState(false);
  // The kept cover is one of the pictures (story 15-01): one photo fewer.
  const max = PHOTO_RULES.max - (cover?.kept ? 1 : 0) - reserved;
  const input = useRef<HTMLInputElement>(null);
  const removed = useRef(new Set<string>());
  const live = useRef<Item[]>([]);
  const list = useRef<HTMLOListElement>(null);
  /** After a move, the control to focus again: the moved photo's same arrow, or its other one once that is disabled. */
  const refocus = useRef<{ key: string; control: "earlier" | "later" } | null>(null);
  useEffect(() => {
    live.current = items;
    const target = refocus.current;
    if (!target) return;
    refocus.current = null;
    list.current?.querySelector<HTMLButtonElement>(`[data-key="${target.key}"] [data-control="${target.control}"]`)?.focus();
  }, [items]);

  useEffect(() => {
    const chosen = items.find((item) => item.key === mainKey && item.status === "ready" && item.uploadId);
    onChange({
      ids: items.flatMap((item) => (item.status === "ready" && item.uploadId ? [item.uploadId] : [])),
      busy: items.some((item) => item.status === "uploading"),
      failed: items.some((item) => item.status === "failed"),
      main: (chosen ?? items.find((item) => item.status === "ready"))?.preview ?? null,
      mainUploadId: chosen?.uploadId ?? null,
    });
  }, [items, mainKey, onChange]);

  // Previews are freed with the section (the form starts again after a send).
  useEffect(() => () => live.current.forEach((item) => item.file && URL.revokeObjectURL(item.preview)), []);

  const update = (key: string, patch: Partial<Item>) => setItems((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));

  async function send(item: Item) {
    if (!item.file) return;
    update(item.key, { status: "uploading", progress: 0, error: undefined });
    const file = item.file;
    const outcome = await uploadPhoto(file, (progress) => update(item.key, { progress }));
    if (removed.current.has(item.key)) {
      if (outcome.ok) void discardPhoto(outcome.photo.id);
      return;
    }
    update(item.key, outcome.ok ? { status: "ready", uploadId: outcome.photo.id, progress: 1 } : { status: "failed", error: outcome.error });
  }

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    const room = max - items.length;
    setFull(files.length > room);
    const added = files.slice(0, Math.max(room, 0)).map<Item>((file) => ({
      key: crypto.randomUUID(),
      file,
      preview: URL.createObjectURL(file),
      status: "uploading",
      progress: 0,
    }));
    setItems((current) => [...current, ...added]);
    for (const item of added) void send(item);
  };

  const remove = (item: Item) => {
    removed.current.add(item.key);
    if (item.file) URL.revokeObjectURL(item.preview);
    if (item.uploadId && !item.attached) void discardPhoto(item.uploadId);
    // The main photo removed: no choice left, the first photo is the fallback (never another one promoted).
    if (item.key === mainKey) setMainKey(null);
    setFull(false);
    setItems((current) => current.filter((other) => other.key !== item.key));
  };

  const move = (index: number, by: -1 | 1) => {
    const to = index + by;
    const atEnd = by === -1 ? to === 0 : to === items.length - 1;
    const same = by === -1 ? "earlier" : "later";
    refocus.current = { key: items[index]!.key, control: atEnd ? (same === "earlier" ? "later" : "earlier") : same };
    setItems((current) => {
      const next = [...current];
      [next[index], next[index + by]] = [next[index + by]!, next[index]!];
      return next;
    });
  };

  /** Which photo wears « Principale »: the chosen one, else the first ready one (the fallback, muted),
   *  the one the preview and the API fall back to; none while nothing is ready. */
  const chosenIndex = items.findIndex((item) => item.key === mainKey);
  const mainIndex = chosenIndex >= 0 ? chosenIndex : items.findIndex((item) => item.status === "ready");
  const slotName = (index: number) => (index < GUIDES ? t(`guides.${index as 0 | 1 | 2 | 3}`) : t("extra", { n: index + 1 }));
  const empties = Math.max(Math.min(max, Math.max(GUIDES, items.length + 1)) - items.length, 0);
  const atCoverLimit = Boolean(cover?.kept) && items.length >= max;
  const errorId = `${id}-photos-error`;

  return (
    <div className="mt-2.5">
      <p className="max-w-[620px] text-[14.5px] text-ink-2">{t("intro")}</p>
      {cover?.box}
      {available ? (
        <>
          {cover?.shown ? <p className="mt-5 font-sans text-[15px] font-semibold text-ink">{t("cover.addOwn")}</p> : null}
          {/* The hint describes the « Photo principale » toggles: only when photos can be added (review round 2, P3). */}
          <p id={`${id}-main-hint`} className="mt-1 max-w-[620px] text-[13px] text-muted">{t("mainHint")}</p>
          <Input
            ref={input}
            id={`${id}-input`}
            type="file"
            accept={PHOTO_ACCEPT}
            multiple
            // The Input's own w-full stays past sr-only: hidden but 100 % wide, it widened the page at 390 px.
            className="sr-only h-px w-px"
            tabIndex={-1}
            aria-label={t("add", { slot: slotName(items.length) })}
            onChange={pick}
          />
          <ol ref={list} aria-label={t("listLabel")} aria-describedby={error ? errorId : undefined} className="mt-4 grid grid-cols-2 gap-3.5 wide:grid-cols-4">
            {items.map((item, index) => (
              <li key={item.key} data-key={item.key} data-slot="photo" data-status={item.status} className="relative aspect-[3/4] overflow-hidden rounded-tile bg-mist">
                {/* A local preview the seller just picked: a blob: URL, nothing for next/image to optimise. */}
                {/* oxlint-disable-next-line nextjs/no-img-element */}
                <img src={item.preview} alt={slotName(index)} className="size-full object-cover" />
                <span aria-hidden="true" className="pointer-events-none absolute inset-[14%_18%] rounded-check border-2 border-dashed border-paper" />
                <div className="absolute inset-x-2 top-2 flex justify-between gap-1">
                  <span className="flex gap-1">
                    <Button
                      variant="bare"
                      type="button"
                      data-control="earlier"
                      className={roundButton}
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                      aria-label={t("earlier", { n: index + 1 })}
                    >
                      ←
                    </Button>
                    <Button
                      variant="bare"
                      type="button"
                      className={roundButton}
                      data-control="later"
                      disabled={index === items.length - 1}
                      onClick={() => move(index, 1)}
                      aria-label={t("later", { n: index + 1 })}
                    >
                      →
                    </Button>
                  </span>
                  <Button variant="bare" type="button" className={roundButton} onClick={() => remove(item)} aria-label={t("remove", { n: index + 1 })}>
                    ×
                  </Button>
                </div>
                {index === mainIndex ? (
                  <Badge
                    variant="glass"
                    data-slot="main-badge"
                    data-fallback={mainKey === null ? "" : undefined}
                    className={cn("absolute top-15 left-2", mainKey === null && "text-muted")}
                  >
                    {t("mainBadge")}
                  </Badge>
                ) : null}
                {item.status === "ready" ? (
                  // The glass sits on a wrapper: the Toggle's own transparent background would beat
                  // `glass-panel` (and its solid fallback when the system asks for less transparency).
                  <div className="absolute inset-x-2 bottom-12 overflow-hidden rounded-field glass-panel">
                    <Toggle
                      size="sm"
                      pressed={item.key === mainKey}
                      onPressedChange={(pressed) => setMainKey(pressed ? item.key : null)}
                      aria-label={t("mainFor", { n: index + 1 })}
                      aria-describedby={`${id}-main-hint`}
                      className="h-8 w-full justify-center rounded-field text-[12px] font-semibold text-ink data-[state=on]:bg-accent data-[state=on]:text-paper"
                    >
                      {t("main")}
                    </Toggle>
                  </div>
                ) : null}
                <div className="absolute inset-x-2 bottom-2 rounded-field px-2.5 py-1.5 text-center text-[12px] font-semibold text-ink glass-panel" aria-live="polite">
                  {item.status === "ready" ? (
                    t("ready", { slot: slotName(index) })
                  ) : item.status === "uploading" ? (
                    <>
                      <span aria-hidden="true">{t("uploading", { percent: Math.round(item.progress * 100) })}</span>
                      <span className="sr-only">{t("uploading", { percent: spokenStep(item.progress) })}</span>
                      <span aria-hidden="true" className="mt-1 block h-1 overflow-hidden rounded-full bg-line">
                        <span className="block h-full bg-accent transition-[width]" style={{ width: `${Math.round(item.progress * 100)}%` }} />
                      </span>
                    </>
                  ) : (
                    <span role="alert" className="block text-danger">
                      {t(`errors.${item.error ?? "failed"}`)}
                      {!FINAL.includes(item.error ?? "failed") ? (
                        <Button variant="bare" type="button" onClick={() => void send(item)} className={cn("ml-1 text-accent-strong underline", focusRing)}>
                          {t("retry")}
                        </Button>
                      ) : null}
                    </span>
                  )}
                </div>
              </li>
            ))}
            {Array.from({ length: empties }, (_, n) => {
              const index = items.length + n;
              return (
                <li key={`empty-${index}`} className="aspect-[3/4]">
                  <Button
                    variant="bare"
                    type="button"
                    onClick={() => input.current?.click()}
                    className={cn(
                      "relative flex size-full flex-col items-center justify-center gap-1.5 rounded-tile bg-mist text-[13.5px] text-muted ring-[1.5px] ring-line-strong ring-inset",
                      focusRing,
                    )}
                  >
                    <span aria-hidden="true" className="pointer-events-none absolute inset-[14%_18%] rounded-check border-2 border-dashed border-line-strong" />
                    <span aria-hidden="true" className="text-[30px] leading-none">
                      +
                    </span>
                    <span className="sr-only">{t("add", { slot: slotName(index) })}</span>
                    <span aria-hidden="true">{slotName(index)}</span>
                  </Button>
                </li>
              );
            })}
            {/* At the limit with the cover kept (story 15-01): « Ajouter une photo » stays, disabled, and the line below says why. */}
            {atCoverLimit ? (
              <li className="aspect-[3/4]">
                <Button
                  variant="bare"
                  type="button"
                  disabled
                  aria-describedby={`${id}-cover-full`}
                  className="flex size-full flex-col items-center justify-center gap-1.5 rounded-tile bg-mist text-[13.5px] text-muted opacity-60 ring-[1.5px] ring-line ring-inset"
                >
                  <span aria-hidden="true" className="text-[30px] leading-none">
                    +
                  </span>
                  {t("cover.add")}
                </Button>
              </li>
            ) : null}
          </ol>
          {atCoverLimit ? (
            <output id={`${id}-cover-full`} className="mt-3 block text-[13px] text-ink-2">
              {t("cover.full", { max: PHOTO_RULES.max })}
            </output>
          ) : full ? (
            <output className="mt-3 block text-[13px] text-ink-2">{t("full", { max })}</output>
          ) : null}
          <p className="mt-4 text-[13px] text-muted">{t("rule", { max: PHOTO_RULES.max })}</p>
          <p className="mt-1 text-[13px] text-ok">{t("tip")}</p>
        </>
      ) : (
        <output className="mt-4 block max-w-[620px] rounded-field bg-mist px-4 py-3 text-[14px] text-ink-2">{t("unavailable")}</output>
      )}
      {error ? (
        <p key={attempt} id={errorId} role="alert" className="mt-2 text-[13px] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
