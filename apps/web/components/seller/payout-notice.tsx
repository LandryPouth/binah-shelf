import type { PayoutNumberView } from "@binah/openapi-client";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { unbroken, useFormat } from "@/lib/format";
import { routes } from "@/lib/navigation";

const LINK = "rounded-sm font-medium text-accent underline-offset-4 hover:underline";

/**
 * A payout number approved or blocked in the last 7 days (story 08-05), on the seller's home and on
 * « Versements »: the email and the WhatsApp notice may be lost, this is read from the database.
 * The API decides how long it shows. `toSettings`: with the way to « Versements ». `unpaid`: the shop
 * is not approved, so no date of payment is said.
 */
export function PayoutNotice({ notice, toSettings = false, unpaid = false }: { notice: NonNullable<PayoutNumberView["notice"]>; toSettings?: boolean; unpaid?: boolean }) {
  const t = useTranslations("sellerSettings.payout.notice");
  const format = useFormat();
  const number = unbroken(notice.phoneMasked);
  return (
    <section data-slot="payout-notice" className="rounded-xl border border-line-strong bg-surface px-5 py-4 text-[14.5px]">
      <p className="text-ink">
        {notice.blockedAt
          ? t("blocked", { number, date: format.date(notice.blockedAt) })
          : notice.change
            ? unpaid
              ? t("changeNotApproved", { number, date: format.date(notice.confirmedAt) })
              : t("change", { number, date: format.date(notice.confirmedAt), activeFrom: format.dateTime(notice.activeFrom) })
            : t("set", { number, date: format.date(notice.confirmedAt) })}
      </p>
      <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-ink-2">
        <span>
          {notice.blockedAt ? t("question") : t("notYou")}{" "}
          <Link href={`${routes.help}#contact`} className={cn(LINK, focusRing)}>
            {t("contact")}
          </Link>
        </span>
        {toSettings ? (
          <Link href={`${routes.sellerSettings}?tab=payout`} className={cn(LINK, focusRing)}>
            {t("see")}
          </Link>
        ) : null}
      </p>
    </section>
  );
}
