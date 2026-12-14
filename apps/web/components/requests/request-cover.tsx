"use client";

import { Button } from "@binah/ui/components/button";
import { Input } from "@binah/ui/components/input";
import { Label } from "@binah/ui/components/label";
import { useTranslations } from "next-intl";
import { type ChangeEvent, useEffect, useId, useRef, useState } from "react";
import { discardPhoto, PHOTO_ACCEPT, type PhotoError, REQUEST_COVERS, uploadPhoto } from "@/lib/photo-upload";

type Cover = { preview: string; status: "uploading" | "ready" | "failed"; progress: number; uploadId?: string; error?: PhotoError };

/** What the form needs of the cover: the ready upload's id, and whether one is still on its way. */
export type CoverState = { id: string | null; busy: boolean };

/**
 * « Une photo de la couverture ? » (story 11-04): one photo, sent straight to Cloudinary through
 * the readers' own route (`/v1/request-photos`), as a copy's photo is. « Retirer » removes it (the
 * API destroys it). The form remounts it (a new `key`) after a send.
 */
export function RequestCover({ onChange, upload = uploadPhoto, discard = discardPhoto }: { onChange: (state: CoverState) => void; upload?: typeof uploadPhoto; discard?: typeof discardPhoto }) {
  const t = useTranslations("requests.form.cover");
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [cover, setCover] = useState<Cover | null>(null);
  // The pick being sent: a removal or a newer pick makes its late answer void.
  const current = useRef(0);

  useEffect(() => {
    onChange({ id: cover?.status === "ready" ? (cover.uploadId ?? null) : null, busy: cover?.status === "uploading" });
  }, [cover, onChange]);

  // The preview is freed with the field.
  const preview = useRef<string | null>(null);
  useEffect(
    () => () => {
      if (preview.current) URL.revokeObjectURL(preview.current);
    },
    [],
  );

  function clear() {
    current.current += 1;
    if (preview.current) URL.revokeObjectURL(preview.current);
    preview.current = null;
    if (cover?.uploadId) void discard(cover.uploadId, fetch, REQUEST_COVERS);
    setCover(null);
  }

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    clear();
    const mine = current.current;
    const url = URL.createObjectURL(file);
    preview.current = url;
    setCover({ preview: url, status: "uploading", progress: 0 });
    const outcome = await upload(file, (progress) => mine === current.current && setCover((was) => was && { ...was, progress }), fetch, undefined, REQUEST_COVERS);
    if (mine !== current.current) {
      if (outcome.ok) void discard(outcome.photo.id, fetch, REQUEST_COVERS);
      return;
    }
    setCover((was) => was && (outcome.ok ? { ...was, status: "ready", progress: 1, uploadId: outcome.photo.id } : { ...was, status: "failed", error: outcome.error }));
  }

  const errorId = `${id}-cover-error`;
  return (
    <div>
      <Label htmlFor={`${id}-cover`} className="mb-2 text-[13px] text-ink-2">
        {t("label")} <span className="text-muted">{t("hint")}</span>
      </Label>
      <Input ref={input} id={`${id}-cover`} type="file" accept={PHOTO_ACCEPT} className="sr-only" tabIndex={-1} onChange={(event) => void pick(event)} />
      {cover ? (
        <div className="flex items-center gap-3.5">
          <div className="relative h-[84px] w-[63px] flex-none overflow-hidden rounded-tile bg-mist">
            {/* A local preview the reader just picked: a blob: URL, nothing for next/image to optimise. */}
            {/* oxlint-disable-next-line nextjs/no-img-element */}
            <img src={cover.preview} alt={t("preview")} className="size-full object-cover" />
          </div>
          <div className="min-w-0 flex-1">
            {cover.status === "uploading" ? (
              <>
                <p className="text-[13px] text-ink-2">
                  <span aria-hidden="true">{t("sending", { percent: Math.round(cover.progress * 100) })}</span>
                  {/* Said at its start, half way and done, not at every percent. */}
                  <span className="sr-only">{t("sending", { percent: cover.progress >= 1 ? 100 : cover.progress >= 0.5 ? 50 : 0 })}</span>
                </p>
                <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-line">
                  <span className="block h-full bg-accent transition-[width]" style={{ width: `${Math.round(cover.progress * 100)}%` }} />
                </span>
              </>
            ) : cover.status === "failed" ? (
              <p id={errorId} role="alert" className="text-[13px] text-accent-strong">
                {t(`errors.${cover.error ?? "failed"}`)}
              </p>
            ) : null}
            <Button type="button" variant="outline" className="mt-2 h-10 px-4 text-[13.5px]" onClick={clear}>
              {t("remove")}
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" variant="outline" className="h-11 px-4 text-[14px]" onClick={() => input.current?.click()}>
          {t("add")}
        </Button>
      )}
    </div>
  );
}
