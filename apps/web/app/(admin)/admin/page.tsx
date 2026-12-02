import { SHOP_RULES } from "@binah/shared";
import { getFormatter, getTranslations } from "next-intl/server";
import { Desk } from "@/components/admin/desk";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { eyebrowClass } from "@/components/home/section-head";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { cityNames, getCallbackRequests, getPendingShops, getStoreChanges } from "@/lib/shops";

/** Dates of the desk read in the platform's country. */
const TIME_ZONE = "Africa/Douala";

/**
 * The guichet (story 03-01: the shops waiting; story 03-04: boards Admin-guichet and
 * Admin-guichet-mobile, limited to what exists — the shops to verify and the callbacks
 * requested; story 03-07: the storefronts' change requests). Everything on it comes from `@Roles('ADMIN')` routes fetched with the visitor's
 * cookies: the layout's gate is UX only (RULES.md). The filter is the URL's `?kind=shops` (the
 * bar's « Boutiques »), read by the queue itself.
 */
export default async function AdminPage() {
  const client = await visitorApi();
  const pending = await getPendingShops(client);
  if (pending.kind === "signedOut") return <SessionRefresh next={routes.admin} />;
  // Not an admin: the layout shows « réservé » in place of this page; nothing to render.
  if (pending.kind === "forbidden") return null;
  const callbacks = (await getCallbackRequests(client)) ?? [];
  const changes = (await getStoreChanges(client)) ?? [];
  const { shops } = pending;
  const t = await getTranslations("adminDesk");
  const format = await getFormatter();
  const cityName = await cityNames();
  const now = new Date();
  const queueLink = (chunks: React.ReactNode) => (
    <a href="#queue" className="text-accent-strong underline decoration-2 underline-offset-[6px] hover:text-accent-deep">
      {chunks}
    </a>
  );

  return (
    <section aria-labelledby="desk-title" className="flex flex-col">
      <div className="pb-7.5 desktop:pb-10">
        <p className={eyebrowClass}>{deskDate(now, format)}</p>
        <h1 id="desk-title" tabIndex={-1} className="mt-4 max-w-[1150px] font-serif text-[clamp(32px,4vw,54px)] leading-[1.08] font-normal text-ink">
          {isMorning(now, format) ? t.rich("brief.morning", { count: shops.length, link: queueLink }) : t.rich("brief.today", { count: shops.length, link: queueLink })}
        </h1>
        {changes.length ? <p className="mt-4 text-muted">{t("brief.changes", { count: changes.length })}</p> : null}
        {callbacks.length ? <p className="mt-4 text-muted">{t("brief.callbacks", { count: callbacks.length })}</p> : null}
      </div>
      <ClientMessages segment="admin">
        <Desk
          shops={shops}
          changes={changes}
          callbacks={callbacks}
          now={now.toISOString()}
          cityNames={Object.fromEntries(SHOP_RULES.cities.map((city) => [city, cityName(city)]))}
        />
      </ClientMessages>
    </section>
  );
}

type Formatter = Awaited<ReturnType<typeof getFormatter>>;

/** The hour and minute in Douala, « 11 » and « 05 ». */
function clock(now: Date, format: Formatter): [number, string] {
  const [hour, minute] = format.dateTime(now, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: TIME_ZONE }).split(":");
  return [Number(hour), minute ?? "00"];
}

/** Before noon in Douala the board's « Ce matin : … »; from noon, « Aujourd’hui : … ». */
function isMorning(now: Date, format: Formatter): boolean {
  return clock(now, format)[0] < 12;
}

/** « Mercredi 2 décembre · 11 h 05 », as the board's eyebrow writes it. */
function deskDate(now: Date, format: Formatter): string {
  const day = format.dateTime(now, { weekday: "long", day: "numeric", month: "long", timeZone: TIME_ZONE });
  const [hour, minute] = clock(now, format);
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} · ${hour} h ${minute}`;
}
