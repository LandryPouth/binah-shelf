"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { CONTACT_KINDS, type ContactKind, type ContactReason, contactProblem } from "@/lib/plain-text-guard";

/** The pause in typing before the warning is checked (story 14-02). */
export const CONTACT_WARNING_DELAY_MS = 400;

/** The contact detail in `value` once typing pauses, `null` when there is none (story 14-02); `kinds` the ones looked for (a module constant). */
export function useContactWarning(value: string, multiline = false, kinds: readonly ContactKind[] = CONTACT_KINDS): ContactReason | null {
  const [reason, setReason] = useState<ContactReason | null>(() => contactProblem(value, { multiline, kinds }));
  useEffect(() => {
    const timer = setTimeout(() => setReason(contactProblem(value, { multiline, kinds })), CONTACT_WARNING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [value, multiline, kinds]);
  return reason;
}

/** The sentence for each reason, in the page's language (`contactGuard`; static keys). */
export function useContactText(): (reason: ContactReason) => string {
  const t = useTranslations("contactGuard");
  return (reason) => {
    switch (reason) {
      case "phone":
        return t("phone");
      case "link":
        return t("link");
      case "email":
        return t("email");
      case "html":
        return t("html");
    }
  };
}

/**
 * The warning under a seller's text field while it holds a phone number, a link, an email or HTML
 * (story 14-02): the field's error slot, in the page's language. It never blocks « Enregistrer »:
 * the API decides.
 */
export function ContactWarning({ id, reason }: { id: string; reason: ContactReason | null }) {
  const text = useContactText();
  if (!reason) return null;
  return (
    <p id={id} aria-live="polite" className="mt-1.5 text-[13px] text-danger">
      {text(reason)}
    </p>
  );
}
