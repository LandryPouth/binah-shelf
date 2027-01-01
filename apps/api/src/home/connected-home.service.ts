import { Injectable, Logger } from '@nestjs/common';
import {
  bookCardsOf,
  bookFactsOf,
  booksOfCopies,
  type HomeBookFact,
  type HomeCopyFact,
  type PageLanguage,
  pickCandidates,
  shopArrivals,
  worksOfBooks,
} from '../catalog/public/index.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Rayon } from '../generated/prisma/enums.js';
import type { SessionUser } from '../identity/public/index.js';
import { boughtCopies, lastDeliveryPlace, orderOnItsWay } from '../orders/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lastRequestCity, latestFoundRequest } from '../requests/public/index.js';
import { ShelfService } from '../shelf/public/index.js';
import { cityShops } from '../shops/public/index.js';
import type { ConnectedHomeDto, HomeCityTileDto, HomeFoundRequestTileDto, HomePlaceDto, HomeShelfTileDto, HomeShopDto, HomeSimilarDto } from './connected-home.dto.js';
import { type Anchor, holdWeekPicks, PICKS_MAX, pickWeek, rankPicks, rankSimilar, type Signals, SIMILAR_MAX, type Taste, TASTES } from './picks.rules.js';
import { type HeldWeek, ReaderSignals, viewDay } from './reader-signals.service.js';

/**
 * Longest each of the home's statements may run before Postgres stops it, as the public home's
 * (`HOME_STATEMENT_TIMEOUT_MS`): a pathological plan never holds a connection. Each block runs
 * apart, so one stopped or failing block is left out (and logged) and the page still renders.
 */
export const HOME_STATEMENT_TIMEOUT_MS = 2_000;

/** How many of the reader's copies (kept, bought) are read: all a shelf may hold. */
const COPIES_READ = 500;
/** How many recent authors count as signals: more would dilute « % pour vous » into noise. */
const AUTHOR_SIGNALS = 10;
/** The books opened over the last 30 days, at most 20, count as signals. */
const VIEW_SIGNAL_DAYS = 30;
const VIEW_SIGNALS = 20;
/** How many books in stock the rules rank. */
const POOL = 300;
/** « Vos libraires »: at most 6 shops. */
const SHOPS_MAX = 6;
const DAY_MS = 24 * 60 * 60 * 1000;
/** The blocks that read the reader's own copies: one left out and no book can be excluded safely. */
const OWN_COPY_BLOCKS: readonly string[] = ['shelf', 'bought', 'copy books'];

type Tx = Prisma.TransactionClient;

/** The facts of a copy the reader keeps or bought, and when. */
type OwnCopy = HomeCopyFact & { at: Date };
/** A book the reader kept, bought or opened, and when. */
type Dated = HomeBookFact & { at: Date };
/** A book the reader opened, and the latest time. */
type Viewed = { bookId: string; viewedAt: Date };

/**
 * The connected home (story 11-07): what concerns the signed-in reader, read through the other
 * modules' public seams, keyed on the session's user only. Rules, not AI (owner decisions 4–6).
 */
@Injectable()
export class ConnectedHomeService {
  private readonly logger = new Logger(ConnectedHomeService.name);
  /** Overridable by a test, to see a stopped block left out. */
  statementTimeoutMs = HOME_STATEMENT_TIMEOUT_MS;

  constructor(
    private readonly prisma: PrismaService,
    private readonly signals: ReaderSignals,
    private readonly shelf: ShelfService,
  ) {}

  async home(user: Pick<SessionUser, 'id' | 'name'>, now: Date = new Date(), lang: PageLanguage = 'fr'): Promise<ConnectedHomeDto> {
    const userId = user.id;
    const viewsSince = new Date(now.getTime() - VIEW_SIGNAL_DAYS * DAY_MS);
    // The blocks the week's picks are ranked on: one left out (its fallback) and the list shown is
    // today's best effort, never held for the week (review 11-07 round 3).
    const failed: string[] = [];
    const [tastes, kept, bought, views] = await Promise.all([
      this.block('tastes', (tx) => this.signals.tastes(tx, userId), [] as Taste[], failed),
      this.block('shelf', (tx) => this.shelf.keptCopies(userId, COPIES_READ, tx), [], failed),
      this.block('bought', (tx) => boughtCopies(tx, userId, COPIES_READ), [], failed),
      this.block('views', (tx) => this.signals.recentViews(tx, userId, viewsSince, new Date(now.getTime() + 1), VIEW_SIGNALS), [] as Viewed[], failed),
    ]);
    const [copyFacts, viewFacts] = await Promise.all([
      this.block('copy books', (tx) => booksOfCopies(tx, [...kept.map((c) => c.listingId), ...bought.map((c) => c.listingId)]), [], failed),
      this.block('viewed books', (tx) => bookFactsOf(tx, views.map((view) => view.bookId)), [], failed),
    ]);
    const factOf = new Map(copyFacts.map((fact) => [fact.listingId, fact]));
    const withFact = (listingId: string, at: Date): OwnCopy[] => {
      const fact = factOf.get(listingId);
      return fact ? [{ ...fact, at }] : [];
    };
    const keptCopies = kept.flatMap((copy) => withFact(copy.listingId, copy.keptAt));
    const boughtBooks = bought.flatMap((copy) => withFact(copy.listingId, copy.paidAt));
    const ownCopies = [...keptCopies, ...boughtBooks].sort((a, b) => b.at.getTime() - a.at.getTime());
    // By work (story 15-14): a book kept or bought is never suggested under its other title.
    const excluded = new Set(ownCopies.map((copy) => copy.workId));
    const viewFactOf = new Map(viewFacts.map((fact) => [fact.bookId, fact]));
    const opened: Dated[] = views.flatMap((view) => {
      const fact = viewFactOf.get(view.bookId);
      return fact ? [{ ...fact, at: view.viewedAt }] : [];
    });
    // Today's signals: the week's list itself is held (`holdWeekPicks`), so what the reader keeps,
    // buys or opens during the week only fills the places a pick leaves (criterion 2).
    const signals = readerSignals(tastes, ownCopies, opened);
    const hasSignals = signalCount(signals) > 0;

    // Without the reader's copies, a book they keep or bought could be suggested: no suggestion
    // at all that time rather than one the spec forbids (review 11-07 round 4).
    const ownUnknown = failed.some((name) => OWN_COPY_BLOCKS.includes(name));
    const [picks, similar, tiles, shops] = await Promise.all([
      ownUnknown ? Promise.resolve([]) : this.picks(userId, signals, excluded, now, lang, tastes, failed),
      ownUnknown ? Promise.resolve(null) : this.similar(userId, ownCopies[0], excluded, now, lang),
      this.tiles(userId, kept.length, ownCopies, now),
      this.yourShops(ownCopies, now),
    ]);
    return {
      greeting: { firstName: firstName(user.name), today: viewDay(now), place: tiles.place },
      shelfCount: kept.length,
      picks,
      hasSignals,
      tiles: { onItsWay: tiles.onItsWay, foundRequest: tiles.foundRequest, shelf: tiles.shelf, city: tiles.city },
      similar,
      tastes,
      shops,
    };
  }

  /**
   * « Pour vous, cette semaine », held for the Douala week (criterion 2, review round 2): the picks
   * held for this week stay as long as they are in stock and not kept or bought; today's ranking
   * only fills the places left (or the whole list, at the first home of the week or after new
   * tastes). The list is written back when it changed, and only when every block it was ranked on
   * answered (`failed` empty) and nothing moved since they were read (`holdPicks`, review round 3):
   * a list ranked without the tastes, or on tastes changed meanwhile, is shown that once and never
   * held for the week. A failed read of the held picks ranks the day's list and writes nothing: the
   * page still renders.
   */
  private async picks(userId: string, signals: Signals, excluded: Set<string>, now: Date, lang: PageLanguage, tastes: readonly Taste[], failed: string[]) {
    const week = pickWeek(now);
    const held = await this.block<{ week: HeldWeek; works: Map<string, string> } | undefined>(
      'held picks',
      async (tx) => {
        const read = await this.signals.heldPicks(tx, userId, week);
        return { week: read, works: await worksOfBooks(tx, (read.picks ?? []).map((pick) => pick.bookId)) };
      },
      undefined,
    );
    const heldPicks = held?.week.picks ?? null;
    const ranked = await this.rankToday(userId, signals, excluded, now, failed);
    // The work of each held id now (story 15-14: a held printing's title may since have been joined);
    // today's ranking names works already.
    const works = new Map([...ranked.map((pick) => [pick.bookId, pick.bookId] as const), ...(held?.works ?? [])]);
    const cards = await this.block('pick cards', (tx) => bookCardsOf(tx, [...new Set(works.values())], lang), new Map(), failed);
    const { picks, changed } = holdWeekPicks(heldPicks, ranked, (workId) => cards.has(workId) && !excluded.has(workId), PICKS_MAX, (bookId) => works.get(bookId));
    if (changed && held !== undefined && failed.length === 0 && picks.length > 0) {
      await this.signals.holdPicks(userId, week, picks, { version: held.week.version, tastes }).catch((error: unknown) => {
        this.logger.warn(`Connected home: the week's picks were not held (${error instanceof Error ? error.name : 'error'})`);
      });
    }
    return picks.flatMap((pick) => {
      const card = cards.get(works.get(pick.bookId) ?? pick.bookId);
      return card ? [{ ...card, matchPercent: pick.matchPercent }] : [];
    });
  }

  /** Today's ranking of the books in stock for the reader's signals (none without a signal). */
  private async rankToday(userId: string, signals: Signals, excluded: Set<string>, now: Date, failed: string[]) {
    if (signalCount(signals) === 0) return [];
    const rayonTastes = signals.tastes.filter((taste): taste is Rayon => taste !== 'ENGLISH' && taste !== 'USED');
    const candidates = await this.block(
      'pick candidates',
      (tx) =>
        pickCandidates(tx, {
          tasteRayons: rayonTastes,
          rayons: signals.rayons,
          authorKeys: signals.authorKeys,
          english: signals.tastes.includes('ENGLISH'),
          used: signals.tastes.includes('USED'),
          excludedBookIds: [...excluded],
          order: 'signals',
          limit: POOL,
        }),
      [],
      failed,
    );
    // A few more than shown, so places left by held picks are filled from the same ranking.
    return rankPicks(candidates, signals, { excluded, readerId: userId, now, limit: 2 * PICKS_MAX });
  }

  /** « Parce que vous avez aimé <livre> »: the reader's latest bought or kept book. */
  private async similar(userId: string, latest: OwnCopy | undefined, excluded: Set<string>, now: Date, lang: PageLanguage): Promise<HomeSimilarDto | null> {
    if (!latest) return null;
    const anchor: Anchor = { bookId: latest.workId, rayon: latest.rayon, authorKey: latest.authorKey };
    const candidates = await this.block(
      'similar candidates',
      (tx) =>
        pickCandidates(tx, {
          tasteRayons: [],
          rayons: anchor.rayon ? [anchor.rayon] : [],
          authorKeys: [anchor.authorKey],
          english: false,
          used: false,
          excludedBookIds: [...excluded],
          order: 'author',
          limit: POOL,
        }),
      [],
    );
    const ids = rankSimilar(candidates, anchor, { excluded, readerId: userId, now, limit: SIMILAR_MAX });
    const cards = await this.block('similar cards', (tx) => bookCardsOf(tx, ids, lang), new Map());
    const books = ids.flatMap((id) => cards.get(id) ?? []);
    return books.length > 0 ? { because: { slug: latest.slug, title: latest.title }, books } : null;
  }

  /** The bento's tiles and the greeting's place: each block on its own, left out when it fails. */
  private async tiles(userId: string, keptCount: number, ownCopies: OwnCopy[], now: Date) {
    const [onItsWay, found, shelf, place] = await Promise.all([
      this.block('on its way', (tx) => orderOnItsWay(tx, userId), null),
      this.foundRequest(userId),
      keptCount > 0 ? this.shelfTile(userId) : Promise.resolve(null),
      this.place(userId),
    ]);
    const ownShops = [...new Set(ownCopies.flatMap((copy) => (copy.storeId ? [copy.storeId] : [])))];
    const city: HomeCityTileDto | null = place
      ? await this.block(
          'city shops',
          async (tx) => {
            const shops = await cityShops(tx, place.city, now, ownShops);
            return shops.count > 0 ? { city: place.city, shops: shops.count, openShopName: shops.openNow?.name ?? null, openShopSlug: shops.openNow?.slug ?? null } : null;
          },
          null,
        )
      : null;
    return { onItsWay, foundRequest: found, shelf, place, city };
  }

  private async foundRequest(userId: string): Promise<HomeFoundRequestTileDto | null> {
    return this.block(
      'found request',
      async (tx) => {
        const found = await latestFoundRequest(tx, userId);
        if (!found) return null;
        const [book] = found.bookId ? await bookFactsOf(tx, [found.bookId]) : [];
        return { title: found.title, shops: found.shops, priceXaf: found.priceXaf, bookSlug: book?.slug ?? null };
      },
      null,
    );
  }

  /** « Mon étagère »: the latest drop not seen yet, else the count alone. */
  private async shelfTile(userId: string): Promise<HomeShelfTileDto | null> {
    return this.block(
      'shelf tile',
      async (tx) => {
        const summary = await this.shelf.summary(userId, tx);
        if (summary.count === 0) return null;
        const [latest] = summary.drops;
        return { count: summary.count, drops: summary.drops.length, dropTitle: latest?.title ?? null, dropLanguage: latest?.language ?? null, dropPriceXaf: latest?.priceXaf ?? null };
      },
      null,
    );
  }

  /** Owner decision 6: the last delivery address, else the last request's city, else none. */
  private async place(userId: string): Promise<HomePlaceDto | null> {
    return this.block(
      'place',
      async (tx) => {
        const address = await lastDeliveryPlace(tx, userId);
        if (address) return { city: address.city, district: address.district };
        const city = await lastRequestCity(tx, userId);
        return city ? { city, district: null } : null;
      },
      null,
    );
  }

  /** « Vos libraires »: the approved shops of the reader's latest copies, with this week's arrivals. */
  private async yourShops(ownCopies: OwnCopy[], now: Date): Promise<HomeShopDto[]> {
    const order = [...new Set(ownCopies.flatMap((copy) => (copy.storeId ? [copy.storeId] : [])))].slice(0, SHOPS_MAX);
    if (order.length === 0) return [];
    const since = new Date(now.getTime() - 7 * DAY_MS);
    const shops = await this.block('your shops', (tx) => shopArrivals(tx, order, since), []);
    return shops
      .sort((a, b) => order.indexOf(a.storeId) - order.indexOf(b.storeId))
      .map((shop) => ({ slug: shop.slug, name: shop.name, arrivals: shop.arrivals }));
  }

  /**
   * Runs one block in its own read transaction, bounded by the statement limit. A failure (the
   * limit, or any error) is logged without the reader's data and answers `fallback`: the block is
   * left out, the page still renders (the public home's pattern, spec edge case). A block named in
   * `failed` (when given) is added to it when it falls back, so the week's picks are not held.
   */
  private async block<T>(name: string, read: (tx: Tx) => Promise<T>, fallback: T, failed?: string[]): Promise<T> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('statement_timeout', ${String(this.statementTimeoutMs)}, true)`;
        return read(tx);
      });
    } catch (error) {
      failed?.push(name);
      this.logger.warn(`Connected home: block « ${name} » left out (${error instanceof Error ? error.name : 'error'}: ${error instanceof Error ? error.message.slice(0, 200) : ''})`);
      return fallback;
    }
  }
}

/** The first word of the account's name (« Aïcha » of « Aïcha Mbarga »). */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

/** How many signals a reader has. */
function signalCount(signals: Signals): number {
  return signals.tastes.length + signals.rayons.length + signals.authorKeys.length;
}

/**
 * The reader's signals: the tastes chosen, the rayons of every copy kept or bought and of the books
 * opened, and the authors of the latest of them (at most 10, by date, kept, bought and opened
 * mixed), each once.
 */
export function readerSignals(tastes: readonly Taste[], ownCopies: readonly Dated[], viewed: readonly Dated[]): Signals {
  const books = [...ownCopies, ...viewed].sort((a, b) => b.at.getTime() - a.at.getTime());
  const rayons = [...new Set(books.flatMap((book) => (book.rayon ? [book.rayon] : [])))];
  const authorKeys = [...new Set(books.map((book) => book.authorKey).filter((key) => key !== ''))].slice(0, AUTHOR_SIGNALS);
  return { tastes: TASTES.filter((taste) => tastes.includes(taste)), rayons, authorKeys };
}
