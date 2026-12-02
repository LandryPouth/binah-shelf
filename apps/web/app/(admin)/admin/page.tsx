import { SHOP_RULES } from "@binah/shared";
import { getFormatter, getTranslations } from "next-intl/server";
import { Desk, type DeskFilter } from "@/components/admin/desk";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { eyebrowClass } from "@/components/home/section-head";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { cityNames, getCallbackRequests, getPendingShops } from "@/lib/shops";

/** Dates of the desk read in the platform's country. */
const TIME_ZONE = "Africa/Douala";

type Props = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

/**
 * The guichet (story 03-01: the shops waiting; story 03-04: boards Admin-guichet and
 * Admin-guichet-mobile, limited to what exists — the shops to verify and the callbacks
 * requested). Everything on it comes from `@Roles('ADMIN')` routes fetched with the visitor's
 * cookies: the layout's gate is UX only (RULES.md). `?kind=shops` opens on the shops' chip
 * (the bar's « Boutiques »).
 */
export default async function AdminPage({ searchParams }: Props = {}) {
  const client = await visitorApi();
  const pending = await getPendingShops(client);
  if (pending.kind === "signedOut") return <SessionRefresh next={routes.admin} />;
  // Not an admin: the layout shows « réservé » in place of this page; nothing to render.
  if (pending.kind === "forbidden") return null;
  const callbacks = (await getCallbackRequests(client)) ?? [];
  const { shops } = pending;
  const t = await getTranslations("adminDesk");
  const format = await getFormatter();
  const cityName = await cityNames();
  const now = new Date();
  const initialFilter: DeskFilter = (await searchParams)?.kind === "shops" ? "shops" : "all";

  return (
    <section aria-labelledby="desk-title" className="flex flex-col">
      <div className="pb-7.5 desktop:pb-10">
        <p className={eyebrowClass}>{deskDate(now, format)}</p>
        <h1 id="desk-title" tabIndex={-1} className="mt-4 max-w-[1150px] font-serif text-[clamp(32px,4vw,54px)] leading-[1.08] font-normal text-ink">
          {t.rich("brief.sentence", {
            count: shops.length,
            link: (chunks) => (
              <a href="#queue" className="text-accent-strong underline decoration-2 underline-offset-[6px] hover:text-accent-deep">
                {chunks}
              </a>
            ),
          })}
        </h1>
        {callbacks.length ? <p className="mt-4 text-muted">{t("brief.callbacks", { count: callbacks.length })}</p> : null}
      </div>
      <ClientMessages segment="admin">
        <Desk
          shops={shops}
          callbacks={callbacks}
          now={now.toISOString()}
          initialFilter={initialFilter}
          cityNames={Object.fromEntries(SHOP_RULES.cities.map((city) => [city, cityName(city)]))}
        />
      </ClientMessages>
    </section>
  );
}

/** « Mercredi 2 décembre · 11 h 05 », as the board's eyebrow writes it. */
function deskDate(now: Date, format: Awaited<ReturnType<typeof getFormatter>>): string {
  const day = format.dateTime(now, { weekday: "long", day: "numeric", month: "long", timeZone: TIME_ZONE });
  const [hour, minute] = format.dateTime(now, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: TIME_ZONE }).split(":");
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} · ${Number(hour)} h ${minute}`;
}
