"use client";

import { isTranslated, type ToggleProps, TranslatedText } from "@binah/translation/react";
import type { Localized } from "@binah/translation/react";
import { Button } from "@binah/ui/components/button";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import type { Ref } from "react";

/** « Voir l’original » / « Voir la traduction »: the shadcn bare button, a 44 px target on a phone. */
function Toggle({ className, children, ...props }: ToggleProps) {
  return (
    <Button
      variant="bare"
      type="button"
      {...props}
      className={cn(
        "inline-flex min-h-11 cursor-pointer items-center font-medium text-accent-strong underline decoration-accent-strong/35 underline-offset-3 hover:decoration-current desktop:min-h-0",
        focusRing,
        className,
      )}
    >
      {children}
    </Button>
  );
}

/**
 * A shop's own words on a copy (story 12-04): in the reader's language when the API translated
 * them, with « Traduit automatiquement · Voir l’original » (a small muted line under the text,
 * board Livre / Livre-mobile); else the words as written, no label. Plain text, never HTML.
 */
export function ShopWords({
  field,
  className,
  textRef,
  slot,
}: {
  field: Localized;
  className?: string;
  textRef?: Ref<HTMLElement>;
  slot?: string;
}) {
  const t = useTranslations("translation");
  return (
    <TranslatedText
      field={field}
      labels={{ translated: t("label"), showOriginal: t("showOriginal"), showTranslation: t("showTranslation") }}
      toggle={Toggle}
      className={className}
      textRef={textRef}
      {...(slot ? { textProps: { "data-slot": slot } } : {})}
      labelClassName="block text-[12.5px] text-muted"
    />
  );
}

/**
 * A shop's own words inside a link (story 12-06, a row of `/stores`): the text in the reader's
 * language with « Traduit automatiquement » under it when translated, but no « Voir l'original »:
 * a button inside a link is not allowed, and the shop's page, one tap away, has it.
 */
export function ShopWordsLine({ field, className }: { field: Localized; className?: string }) {
  const t = useTranslations("translation");
  const translated = isTranslated(field);
  return (
    <>
      <span lang={(translated ? field.lang : field.sourceLang) ?? undefined} className={className}>
        {translated ? field.value : field.original}
      </span>
      {translated ? (
        <span className="block text-[12.5px] text-muted" data-slot="translation-label">
          {t("label")}
        </span>
      ) : null}
    </>
  );
}
