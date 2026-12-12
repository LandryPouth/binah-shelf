"use client";

import { type ToggleProps, TranslatedText } from "@binah/translation/react";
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
