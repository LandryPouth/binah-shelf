import type { HandoverMode, Locale } from '../generated/prisma/enums.js';
import type { MailContent } from '../common/mail/templates.js';
import { webLink } from '../common/mail/templates.js';
import { copyTitle } from '../common/format.js';

/**
 * What the shop owner's new-order email may say (story 14-05). The buyer's name, phone and
 * address are not part of it: they stay behind the seller's session (« Vos colis »). Only the
 * district of a delivery shows, as « Vos colis » does.
 */
export interface NewOrderFacts {
  ref: string;
  mode: HandoverMode;
  /** The delivery's district (snapshot); null for a pickup. */
  district: string | null;
  /** What the shop receives (story 08-03), never the reader's total. */
  payoutXaf: number;
  /** The seller's answer deadline (07-06's `acceptBy`). */
  acceptBy: Date;
  /** When the order was paid: the deadline reads « demain » when it falls on the next day. */
  paidAt: Date;
  /** `language`: the copy's as ordered (story 15-15); null: none was kept. */
  items: Array<{ title: string; language: string | null; quantity: number }>;
}

/** Shop hours are Douala's (UTC+1, no daylight saving). */
const TIME_ZONE = 'Africa/Douala';
const SHOWN_TITLES = 3;

/** Whole francs, grouped as the reader's language writes them: « 14 000 F », "14,000 F". */
function francs(amount: number, locale: Locale): string {
  const grouped = String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, locale === 'en' ? ',' : ' ');
  return `${grouped} F`;
}

/** Year-month-day and hour-minute of `date` in Douala. */
function doualaParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { day: Date.UTC(get('year'), get('month') - 1, get('day')), hour: get('hour'), minute: get('minute') };
}

const DAY = 86_400_000;

/** « avant 16 h 30 », « avant demain 9 h », « avant le 14/12 à 9 h » — and their English. */
function deadline(acceptBy: Date, paidAt: Date, locale: Locale): string {
  const due = doualaParts(acceptBy);
  const days = Math.round((due.day - doualaParts(paidAt).day) / DAY);
  const mm = String(due.minute).padStart(2, '0');
  if (locale === 'en') {
    const time = `${due.hour}:${mm}`;
    if (days <= 0) return `to accept by ${time}`;
    if (days === 1) return `to accept by ${time} tomorrow`;
    const date = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, day: 'numeric', month: 'short' }).format(acceptBy);
    return `to accept by ${time} on ${date}`;
  }
  const time = due.minute === 0 ? `${due.hour} h` : `${due.hour} h ${mm}`;
  if (days <= 0) return `à accepter avant ${time}`;
  if (days === 1) return `à accepter avant demain ${time}`;
  const date = new Intl.DateTimeFormat('fr-FR', { timeZone: TIME_ZONE, day: 'numeric', month: 'short' }).format(acceptBy);
  return `à accepter avant le ${date} à ${time}`;
}

function handover(mode: HandoverMode, district: string | null, locale: Locale): string {
  if (locale === 'en') {
    if (mode === 'CUSTOMER_PICKUP') return 'Pickup at the shop';
    return district ? `Delivery to ${district}` : 'Delivery';
  }
  // Two modes (story 07-08): the shop delivers itself, so a delivery is « Livraison », never a courier.
  if (mode === 'CUSTOMER_PICKUP') return 'Retrait à la boutique';
  return district ? `Livraison à ${district}` : 'Livraison';
}

/** « Petit Pays, Les Impatientes (×2), Deep Work (anglais) et 2 autres ». */
function titles(items: NewOrderFacts['items'], locale: Locale): string {
  const shown = items.slice(0, SHOWN_TITLES).map((item) => copyTitle(locale, item.title, item.language, item.quantity));
  const rest = items.length - shown.length;
  if (rest <= 0) return shown.join(', ');
  return `${shown.join(', ')} ${locale === 'en' ? `and ${rest} more` : `et ${rest} ${rest === 1 ? 'autre' : 'autres'}`}`;
}

/**
 * The email that tells a shop owner an order was paid (story 14-05), in the owner's language
 * (French when unset): the ref, the books, the handover, what the shop receives, the deadline to accept, and one
 * button to the parcel's page `/<locale>/seller/orders/<ref>` (story 07-07).
 */
export function newOrderMail(order: NewOrderFacts, locale: Locale, env?: NodeJS.ProcessEnv): MailContent {
  const count = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const link = webLink(`/seller/orders/${encodeURIComponent(order.ref)}`, locale, { env });
  const payout = francs(order.payoutXaf, locale);
  if (locale === 'en') {
    return {
      subject: `New order ${order.ref} · ${count} ${count === 1 ? 'book' : 'books'} · ${payout} for you`,
      line: `New paid order ${order.ref}: ${titles(order.items, locale)}. ${handover(order.mode, order.district, locale)}. For you: ${payout}, ${deadline(order.acceptBy, order.paidAt, locale)}.`,
      button: 'See the parcel',
      link,
    };
  }
  return {
    subject: `Nouvelle commande ${order.ref} · ${count} ${count === 1 ? 'livre' : 'livres'} · ${payout} pour vous`,
    line: `Nouvelle commande payée ${order.ref} : ${titles(order.items, locale)}. ${handover(order.mode, order.district, locale)}. Pour vous : ${payout}, ${deadline(order.acceptBy, order.paidAt, locale)}.`,
    button: 'Voir le colis',
    link,
  };
}
