"use client";

import { Button } from "@binah/ui/components/button";
import { Input } from "@binah/ui/components/input";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { discardPhoto, PHOTO_ACCEPT, type PhotoError, uploadPhoto } from "@/lib/photo-upload";

/** What the form needs of the table of contents: its ready upload, or whether it is on its way or failed (both stop the send). */
export type TableOfContentsState = { uploadId: string | null; busy: boolean; failed: boolean };

/** `attached`: the draft's own (story 15-06's studio), never destroyed from here; `file`: one picked now. */
type Shot = { file?: File; preview: string; status: "uploading" | "ready" | "failed"; progress: number; uploadId?: string; error?: PhotoError; attached?: boolean };

/** A `blob:` preview of a picked file is freed; a saved photo's URL is not one. */
const free = (preview: string) => preview.startsWith("blob:") && URL.revokeObjectURL(preview);

/**
 * « Table des matières (si possible) » (story 11-05, owner decision 5): one optional photo of the
 * table of contents, under the copy's photos. It goes straight to Cloudinary like the others; the
 * API stores it as the copy's last photo, marked, and the book page shows it last. It is one of
 * the 6 pictures: with no room left (`room` 0), it says so and adds nothing. Never required.
 */
export function TableOfContentsPhoto({
  id,
  room,
  onChange,
  initial = null,
}: {
  id: string;
  room: number;
  onChange: (state: TableOfContentsState) => void;
  /** The draft's table of contents as saved, shown again when the studio opens. */
  initial?: { id: string; url: string } | null;
}) {
  const t = useTranslations("listingPhotos.tableOfContents");
  const tPhotos = useTranslations("listingPhotos");
  const [shot, setShot] = useState<Shot | null>(() =>
    initial ? { preview: initial.url, status: "ready", progress: 1, uploadId: initial.id, attached: true } : null,
  );
  const input = useRef<HTMLInputElement>(null);
  const current = useRef<Shot | null>(null);

  useEffect(() => {
    current.current = shot;
    onChange({ uploadId: shot?.status === "ready" ? (shot.uploadId ?? null) : null, busy: shot?.status === "uploading", failed: shot?.status === "failed" });
  }, [shot, onChange]);
  // The preview is freed with the section (the form starts again after a send).
  useEffect(
    () => () => {
      if (current.current) free(current.current.preview);
    },
    [],
  );

  async function send(file: File, preview: string) {
    setShot({ file, preview, status: "uploading", progress: 0 });
    const outcome = await uploadPhoto(file, (progress) => setShot((now) => (now?.preview === preview ? { ...now, progress } : now)));
    if (current.current?.preview !== preview) {
      if (outcome.ok) void discardPhoto(outcome.photo.id);
      return;
    }
    setShot((now) =>
      now?.preview === preview ? (outcome.ok ? { ...now, status: "ready", progress: 1, uploadId: outcome.photo.id } : { ...now, status: "failed", error: outcome.error }) : now,
    );
  }

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    void send(file, URL.createObjectURL(file));
  };

  const remove = () => {
    if (!shot) return;
    if (shot.uploadId && !shot.attached) void discardPhoto(shot.uploadId);
    free(shot.preview);
    current.current = null;
    setShot(null);
  };

  const full = shot === null && room <= 0;
  return (
    <div data-slot="table-of-contents" className="mt-6 border-t border-line pt-5">
      <p id={`${id}-label`} className="font-sans text-[15px] font-semibold text-ink">
        {t("label")}
      </p>
      <p id={`${id}-hint`} className="mt-1 max-w-[620px] text-[13px] text-muted">
        {t("hint")}
      </p>
      <Input ref={input} id={`${id}-input`} type="file" accept={PHOTO_ACCEPT} className="sr-only h-px w-px" tabIndex={-1} aria-label={t("add")} onChange={pick} />
      <div className="mt-3 flex items-start gap-4">
        {shot ? (
          <div className="relative aspect-[3/4] w-[132px] overflow-hidden rounded-tile bg-mist" data-status={shot.status}>
            {/* A local preview the seller just picked (a blob: URL), or the draft's saved one: nothing for next/image to optimise. */}
            {/* oxlint-disable-next-line nextjs/no-img-element */}
            <img src={shot.preview} alt={t("label")} className="size-full object-cover" />
            <div className="absolute inset-x-2 bottom-2 rounded-field px-2 py-1 text-center text-[12px] font-semibold text-ink glass-panel" aria-live="polite">
              {shot.status === "ready" ? (
                t("ready")
              ) : shot.status === "uploading" ? (
                tPhotos("uploading", { percent: Math.round(shot.progress * 100) })
              ) : (
                <span role="alert" className="text-danger">
                  {tPhotos(`errors.${shot.error ?? "failed"}`)}
                </span>
              )}
            </div>
          </div>
        ) : null}
        <div className="flex flex-col gap-2">
          {shot ? (
            <Button type="button" variant="outline" className="h-11 rounded-full border-line-strong bg-transparent px-4 text-[14px]" onClick={remove}>
              {t("remove")}
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              disabled={full}
              aria-describedby={`${id}-hint${full ? ` ${id}-full` : ""}`}
              className={cn("h-11 rounded-full border-line-strong bg-transparent px-4 text-[14px]", focusRing)}
              onClick={() => input.current?.click()}
            >
              {t("add")}
            </Button>
          )}
          {full ? (
            <output id={`${id}-full`} className="text-[13px] text-ink-2">
              {t("full")}
            </output>
          ) : null}
        </div>
      </div>
    </div>
  );
}
