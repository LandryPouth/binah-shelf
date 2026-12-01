import { getFormatter, getTranslations } from "next-intl/server";
import { ApproveShopButton } from "@/components/admin/approve-shop-button";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { cityNames, getPendingShops } from "@/lib/shops";

/** Dates of the desk read in the platform's country. */
const TIME_ZONE = "Africa/Douala";

/**
 * The guichet (story 03-01: the shops waiting for validation; story 03-04 styles it to board
 * Admin-guichet). Everything on it comes from `@Roles('ADMIN')` routes fetched with the
 * visitor's cookies: the layout's gate is UX only (RULES.md).
 */
export default async function AdminPage() {
  const pending = await getPendingShops(await visitorApi());
  if (pending.kind === "signedOut") return <SessionRefresh next={routes.admin} />;
  // Not an admin: the layout shows « réservé » in place of this page; nothing to render.
  if (pending.kind === "forbidden") return null;
  const { shops } = pending;
  const t = await getTranslations("adminDesk.applications");
  const cityName = await cityNames();
  const format = await getFormatter();

  return (
    <section aria-labelledby="applications-title" className="flex max-w-[880px] flex-col gap-6">
      <h1 id="applications-title" tabIndex={-1} className="font-serif text-4xl leading-none font-normal text-ink desktop:text-[48px]">
        {t("title")}
      </h1>
      {shops.length === 0 ? (
        <p className="text-[15px] text-ink-2">{t("empty")}</p>
      ) : (
        <ClientMessages segment="admin">
          <ul className="divide-y divide-line border-y border-line">
            {shops.map((shop) => (
              <li key={shop.id} className="flex flex-col gap-3 py-4 desktop:flex-row desktop:items-center desktop:justify-between">
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="font-serif text-[22px] leading-tight break-words text-ink">{shop.name}</p>
                  <p className="text-[14px] text-ink-2">{t("place", { district: shop.district, city: cityName(shop.city) })}</p>
                  <p className="text-[13px] text-muted">
                    {t("owner", {
                      name: shop.owner.name,
                      date: shop.submittedAt
                        ? format.dateTime(new Date(shop.submittedAt), { day: "numeric", month: "long", year: "numeric", timeZone: TIME_ZONE })
                        : "",
                    })}
                  </p>
                </div>
                <ApproveShopButton id={shop.id} name={shop.name} />
              </li>
            ))}
          </ul>
        </ClientMessages>
      )}
    </section>
  );
}
