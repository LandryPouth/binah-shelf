import { type ComponentType, type ElementType, type ReactNode, type Ref, useState } from "react";
import { isTranslated } from "../core/types.js";
import type { Localized } from "../core/types.js";

/** The app's words (its message catalogue): « Traduit automatiquement », « Voir l'original », « Voir la traduction ». */
export type TranslatedTextLabels = {
  translated: string;
  showOriginal: string;
  showTranslation: string;
};

/** The app's button (shadcn `Button` `bare`): the package imposes no style and no component of its own. */
export type ToggleProps = {
  onClick: () => void;
  className?: string;
  children: ReactNode;
};

export type TranslatedTextProps = {
  field: Localized;
  labels: TranslatedTextLabels;
  /** The button that switches between the translation and the original. */
  toggle: ComponentType<ToggleProps>;
  /** The text's element (default `p`), its classes, data attributes and ref. */
  as?: ElementType;
  className?: string;
  textRef?: Ref<HTMLElement>;
  textProps?: Record<`data-${string}`, string>;
  /** The label line's classes, and the button's. */
  labelClassName?: string;
  toggleClassName?: string;
};

/**
 * A field the reader may see translated (story 12-04): the translation with « Traduit
 * automatiquement · Voir l'original » under it, one tap showing the shop's own words and back.
 * The shown text carries its `lang` (the target on the translation, the source on the original,
 * left out when unknown). The button's name says what a tap shows: it has no pressed state.
 * Any other status shows the original alone, no label. Plain text only: never HTML. Local
 * state, no network.
 */
export function TranslatedText({ field, labels, toggle: Toggle, as: Tag = "p", className, textRef, textProps, labelClassName, toggleClassName }: TranslatedTextProps) {
  const [showOriginal, setShowOriginal] = useState(false);
  if (!isTranslated(field)) {
    return (
      <Tag ref={textRef} lang={field.sourceLang ?? undefined} className={className} {...textProps}>
        {field.original}
      </Tag>
    );
  }
  const shown = showOriginal ? { text: field.original, lang: field.sourceLang ?? undefined } : { text: field.value, lang: field.lang ?? undefined };
  return (
    <>
      <Tag ref={textRef} lang={shown.lang} className={className} {...textProps}>
        {shown.text}
      </Tag>
      <span className={labelClassName} data-slot="translation-label">
        {showOriginal ? null : <span>{labels.translated} · </span>}
        {/* Its name says what a tap shows (« Voir l'original » / « Voir la traduction »): no pressed state to read on top of it. */}
        <Toggle onClick={() => setShowOriginal((value) => !value)} className={toggleClassName}>
          {showOriginal ? labels.showTranslation : labels.showOriginal}
        </Toggle>
      </span>
    </>
  );
}

/** What an edit form shows for a field: the shop's own words, never a translation. */
export function editableValue(field: Localized): string {
  return field.original;
}
