import { useTranslations } from "next-intl";
import { useFormat } from "@/lib/format";
import type { EntryRefusal } from "@/lib/owner-entries";

/** The sentence of a refusal, with the most that can be recorded where the API gave it. */
export function useOutcomeText() {
  const t = useTranslations("ownerEntries.refusals");
  const tError = useTranslations("errors");
  const format = useFormat();
  return (refusal: EntryRefusal): string => {
    if (refusal.code === "ABOVE_YOUR_SHARE") return t("aboveShare", { amount: format.price(refusal.amountXaf) });
    if (refusal.code === "ABOVE_CASH") return t("aboveCash", { amount: format.price(refusal.amountXaf) });
    // Asked with its own sentence and button, never shown as an error.
    if (refusal.code === "SAME_ENTRY_RECENTLY") return "";
    // check-messages-ignore: every API code has errors.<CODE> (__tests__/api-codes.test.ts)
    return tError(refusal.code);
  };
}
