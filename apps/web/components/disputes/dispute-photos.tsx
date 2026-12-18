"use client";

import { Button } from "@binah/ui/components/button";
import { Input } from "@binah/ui/components/input";
import { Label } from "@binah/ui/components/label";
import { PlusIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ChangeEvent, useEffect, useId, useRef, useState } from "react";
import { DISPUTE_PHOTOS_MAX } from "@/lib/disputes";
import { discardPhoto, PHOTO_ACCEPT, type PhotoError, uploadPhoto } from "@/lib/photo-upload";

type Photo = { key: number; preview: string; status: "uploading" | "ready" | "failed"; progress: number; uploadId?: string; error?: PhotoError };

/** What the form needs of the photos: the ready uploads' ids, and whether one is still on its way. */
export type DisputePhotosState = { ids: string[]; busy: boolean };

/**
 * « Vos photos » of a dispute (story 09-04): up to 3, each sent straight to Cloudinary through the
 * party's own upload route (`/v1/request-photos` for the reader, `/v1/seller/photo-uploads` for the
 * shop), as a copy's photo is: same types, sizes and cleanup. A phone's picker offers the camera and the gallery: no `capture`, as listing-photos.tsx (the spec's « camera first » is set aside, plan.md Decisions).
 * « Retirer » removes one (the API destroys it). The form remounts it (a new `key`) after a send.
 */
export function DisputePhotos({
  base,
  label,
  hint,
  onChange,
  upload = uploadPhoto,
  discard = discardPhoto,
}: {
  base: string;
  label: string;
  hint?: string;
  onChange: (state: DisputePhotosState) => void;
  upload?: typeof uploadPhoto;
  discard?: typeof discardPhoto;
}) {
  const t = useTranslations("disputes.photos");
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const next = useRef(0);
  // The keys removed while sending: a late answer for one of them is discarded.
  const removed = useRef(new Set<number>());
  const previews = useRef(new Map<number, string>());

  useEffect(() => {
    onChange({ ids: photos.flatMap((photo) => (photo.status === "ready" && photo.uploadId ? [photo.uploadId] : [])), busy: photos.some((photo) => photo.status === "uploading") });
  }, [photos, onChange]);

  useEffect(() => {
    const urls = previews.current;
    return () => {
      for (const url of urls.values()) URL.revokeObjectURL(url);
    };
  }, []);

  function remove(photo: Photo) {
    removed.current.add(photo.key);
    URL.revokeObjectURL(photo.preview);
    previews.current.delete(photo.key);
    if (photo.uploadId) void discard(photo.uploadId, fetch, base);
    setPhotos((was) => was.filter((other) => other.key !== photo.key));
  }

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || photos.length >= DISPUTE_PHOTOS_MAX) return;
    const key = next.current++;
    const preview = URL.createObjectURL(file);
    previews.current.set(key, preview);
    setPhotos((was) => [...was, { key, preview, status: "uploading", progress: 0 }]);
    const set = (change: Partial<Photo>) => setPhotos((was) => was.map((photo) => (photo.key === key ? { ...photo, ...change } : photo)));
    const outcome = await upload(file, (progress) => !removed.current.has(key) && set({ progress }), fetch, undefined, base);
    if (removed.current.has(key)) {
      if (outcome.ok) void discard(outcome.photo.id, fetch, base);
      return;
    }
    set(outcome.ok ? { status: "ready", progress: 1, uploadId: outcome.photo.id } : { status: "failed", error: outcome.error });
  }

  return (
    <div>
      <Label htmlFor={`${id}-photo`} className="mb-2 text-[13px] text-ink-2">
        {label} {hint ? <span className="font-normal text-muted">{hint}</span> : null}
      </Label>
      <Input ref={input} id={`${id}-photo`} type="file" accept={PHOTO_ACCEPT} className="sr-only" tabIndex={-1} onChange={(event) => void pick(event)} />
      <ul aria-label={label} className="flex flex-wrap gap-2.5">
        {photos.map((photo, index) => (
          <li key={photo.key} className="relative size-[72px] overflow-hidden rounded-tile bg-mist desktop:size-[86px]">
            {/* A local preview the party just picked: a blob: URL, nothing for next/image to optimise. */}
            {/* oxlint-disable-next-line nextjs/no-img-element */}
            <img src={photo.preview} alt={t("preview", { n: index + 1 })} className="size-full object-cover" />
            {photo.status === "uploading" ? (
              <span aria-hidden="true" className="absolute inset-x-1.5 bottom-1.5 block h-1.5 overflow-hidden rounded-full bg-paper/70">
                <span className="block h-full bg-accent transition-[width]" style={{ width: `${Math.round(photo.progress * 100)}%` }} />
              </span>
            ) : null}
            {photo.status === "failed" ? (
              <span role="alert" className="absolute inset-x-0 bottom-0 bg-paper/90 px-1 py-0.5 text-center text-[11px] leading-tight text-accent-strong">
                {t(`errors.${photo.error ?? "failed"}`)}
              </span>
            ) : null}
            <Button type="button" variant="secondary" size="icon" className="absolute top-1 right-1 size-7 rounded-full" aria-label={t("remove", { n: index + 1 })} onClick={() => remove(photo)}>
              <XIcon aria-hidden="true" className="size-3.5" />
            </Button>
          </li>
        ))}
        {photos.length < DISPUTE_PHOTOS_MAX ? (
          <li>
            <Button type="button" variant="outline" className="size-[72px] rounded-tile border-dashed text-muted desktop:size-[86px]" aria-label={t("add")} onClick={() => input.current?.click()}>
              <PlusIcon aria-hidden="true" className="size-6" />
            </Button>
          </li>
        ) : null}
      </ul>
      <p className="mt-2 text-[12.5px] text-muted" aria-live="polite">
        {t("count", { count: photos.length, max: DISPUTE_PHOTOS_MAX })}
      </p>
    </div>
  );
}
