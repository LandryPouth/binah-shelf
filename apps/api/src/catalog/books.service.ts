import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { BookCondition, BookFormat, City, Rayon } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { editionOfThePage, languageOfThePage, offerSummary } from './book-page.js';
import { type BookPageDto, SAME_RAYON_MAX } from './book-page.dto.js';
import type { EditionLabelDto } from './edition-label.dto.js';
import { type BookCardRow, bookCards } from './book-cards.js';
import { HOME_MAX_AGE_S, HOME_STATEMENT_TIMEOUT_MS } from './home.service.js';
import { type BookOffer, type OfferPhoto, bookOffers, offerHandovers, offerPhotos } from './in-stock-copies.js';
import type { BookCardDto, PageLanguage } from './search.dto.js';
import { allowedPhotoUrl, stoppedByTimeout, toSearchCard } from './search.service.js';
import { BOOK_SUMMARY, ContentTranslation, LISTING_DESCRIPTION, NO_AUTHOR, type LocalizedDto, type ReaderLocale, shopAuthor } from '../translation/public/index.js';
import { bookTitles } from './title-aliases/title-aliases.js';
import { type Printing, printingsOfSlug } from './works.js';

/** A shop the seam did not answer for (approved a moment ago): pickup only, as a shop with no zone. */
const NO_HANDOVER = { deliveryFromXaf: null, pickup: true, zones: [], grid: { districts: [], rests: [] }, pickupAddress: null, pickupNote: null, pausedUntil: null };

/** An edition of the work, as the page reads it. */
type Edition = {
  id: string;
  isbn: string | null;
  publisher: string | null;
  publishedYear: number | null;
  format: BookFormat | null;
  pages: number | null;
};

/** The reference block of the page: an edition's columns, or none (every one null). */
function reference(edition: Edition | undefined) {
  return {
    isbn: edition?.isbn ?? null,
    publisher: edition?.publisher ?? null,
    publishedYear: edition?.publishedYear ?? null,
    format: edition?.format ?? null,
    pages: edition?.pages ?? null,
  };
}

/**
 * How the page labels an offer with its edition (story 04-01): `{ edition }` (publisher, format,
 * year) among `editions`, the editions of the offers when they are several (story 04-09). Two editions whose publisher, format and year are the same would read alike:
 * each of them then carries its ISBN too (review 04-01 round 1).
 */
function labeller(editions: Edition[]): (editionId: string) => { edition?: EditionLabelDto } {
  if (editions.length < 2) return () => ({});
  const byId = new Map(editions.map((e) => [e.id, e]));
  const key = (e: Edition) => JSON.stringify([e.publisher, e.format, e.publishedYear]);
  const alike = new Map<string, number>();
  for (const e of editions) alike.set(key(e), (alike.get(key(e)) ?? 0) + 1);
  return (editionId) => {
    const e = byId.get(editionId);
    if (!e) return {};
    const isbn = alike.get(key(e))! > 1 && e.isbn !== null ? { isbn: e.isbn } : {};
    return { edition: { publisher: e.publisher, format: e.format, publishedYear: e.publishedYear, ...isbn } };
  };
}

/** How long a rail that could not be read is left out before the next try (a slow database is not asked again at every page). */
export const RAIL_RETRY_MS = 10_000;

@Injectable()
export class BooksService {
  /** Longest the rail's read may run (the home's limit); overridable by a test. */
  statementTimeoutMs = HOME_STATEMENT_TIMEOUT_MS;
  /** How long a rayon's rail is reused in this process (the home's 60 s); overridable by a test. */
  railMaxAgeMs = HOME_MAX_AGE_S * 1000;

  private rails = new Map<`${Rayon}:${PageLanguage}`, { until: number; value: Promise<BookCardDto[]> }>();
  private readonly logger = new Logger(BooksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly translation: ContentTranslation,
  ) {}

  /**
   * The book page of `slug` (story 04-09, rule P5 rewritten), or null when the book is unknown
   * (every book is public at once, story 04-08): the work, and every offer in stock of the book read through the
   * catalog's seam (`bookOffers`: public copies of approved shops, cheapest first), each with its
   * photos. The book is the work (story 15-11): whichever printing the address names, its offers are
   * of every printing and every edition, and its title, author and summary are those of the printing
   * in the page's language, else the oldest. The details are the edition of every offer (with none,
   * the work's only edition); offers of several editions leave them empty and carry their own label
   * (`editionOfThePage`).
   */
  async findBookPage(slug: string, locale: ReaderLocale = 'fr'): Promise<BookPageDto | null> {
    const printings = await this.prisma.$queryRaw<Printing[]>(printingsOfSlug(slug));
    const oldest = printings[0];
    if (!oldest) return null;
    const inLanguage = (language: string) => printings.find((p) => p.language === language) ?? oldest;
    const head = inLanguage(locale);
    // Its summary, else another printing's (the oldest that has one).
    const { summary: text, summaryLang } = head.summary ? head : (printings.find((p) => p.summary) ?? head);
    const bookId = head.id;
    const [editions, offers, sameRayon] = await Promise.all([
      this.prisma.bookEdition.findMany({
        where: { bookId: { in: printings.map((p) => p.id) } },
        select: { id: true, isbn: true, publisher: true, publishedYear: true, format: true, pages: true },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.offers(bookId),
      head.rayon ? this.sameRayon(printings.map((p) => p.slug), head.rayon, locale) : [],
    ]);
    // How each shop hands its copies over (story 07-03): its cheapest delivery fee, pickup, a pause.
    // Each description in the reader's language (story 12-04): never throws, the original on any failure.
    // The book's summary too (story 12-06): one text shared by every shop selling it, one memory entry per language.
    const [photos, handovers, descriptions, summary, titles] = await Promise.all([
      this.photos(offers),
      offerHandovers(this.prisma, offers.map((o) => o.storeId), new Date()),
      this.descriptions(offers, locale),
      text ? this.translation.localize([{ field: BOOK_SUMMARY, text, sourceLang: summaryLang, author: NO_AUTHOR }], locale).then(([field]) => field ?? null) : null,
      // Its titles in other languages (story 15-03), of every printing.
      bookTitles(this.prisma, bookId),
    ]);
    const { shown, labelled } = editionOfThePage(offers, editions.map((e) => e.id));
    const header = await this.picture(offers, editions, photos, head.language);
    const among = new Set(offers.map((o) => o.editionId));
    const label = labelled ? labeller(editions.filter((e) => among.has(e.id))) : () => ({});
    return {
      slug: head.slug,
      title: head.title,
      author: head.author,
      rayon: head.rayon,
      language: languageOfThePage(offers, head.language),
      // « Réunir avec un autre titre » (story 15-16): a French or English title whose author names somebody,
      // whichever of its printings the page's language chose (the join reads it the same way, `printingAt`).
      joinable: head.workAuthor !== null && printings.some((p) => p.workKey === head.workKey && (p.language === 'fr' || p.language === 'en')),
      addresses: { fr: inLanguage('fr').slug, en: inLanguage('en').slug },
      summary,
      ...reference(editions.find((e) => e.id === shown)),
      ...header,
      offers: offers.map((o) => ({
        listingId: o.listingId,
        store: { slug: o.storeSlug, name: o.storeName, district: o.district, city: o.city as City },
        priceXaf: o.priceXaf,
        condition: o.condition as BookCondition,
        quantity: o.quantity,
        photos: photos.get(o.listingId)?.photos ?? [],
        tableOfContentsUrl: photos.get(o.listingId)?.tableOfContentsUrl ?? null,
        coverIncluded: o.keptCoverUrl !== null && allowedPhotoUrl(o.keptCoverUrl) !== null,
        language: o.language,
        // The copy's own title when it is the book's other one (story 15-12).
        title: o.workKey === head.workKey ? null : o.title,
        description: descriptions.get(o.listingId) ?? null,
        handover: handovers.get(o.storeId) ?? NO_HANDOVER,
        ...label(o.editionId),
      })),
      ...offerSummary(offers),
      sameRayon,
      otherTitles: titles.map(({ id, title, language, linkedSlug, fullWeight, separates }) => ({ id, title, language, linkedSlug, fullWeight, separates })),
    };
  }

  /** Each offer's description as the reader should read it (story 12-04), by listing; none for an offer without one. */
  private async descriptions(offers: BookOffer[], locale: ReaderLocale): Promise<Map<string, LocalizedDto>> {
    const described = offers.filter((o): o is BookOffer & { description: string } => o.description !== null && o.description !== '');
    const fields = await this.translation.localize(
      described.map((o) => ({ field: LISTING_DESCRIPTION, text: o.description, sourceLang: o.descriptionLang, author: shopAuthor(o.storeId) })),
      locale,
    );
    return new Map(described.map((o, i) => [o.listingId, fields[i]!]));
  }

  /**
   * The header picture (story 15-01, the card rule of `cardPicture`, over the offers): the FOUND
   * cover of the cheapest offer's edition that has one, the offers in `language` (the title's) first
   * (story 15-14, as every card), credited to Open Library; else the cheapest offer's main photo;
   * else none (the web draws a cover).
   */
  private async picture(
    offers: BookOffer[],
    editions: Edition[],
    photos: Map<string, { photos: string[] }>,
    language: string | null,
  ): Promise<Pick<BookPageDto, 'picture' | 'coverCredit'>> {
    const isbnOf = new Map(editions.map((e) => [e.id, e.isbn]));
    const isbns = [...new Set(offers.map((o) => isbnOf.get(o.editionId)).filter((isbn): isbn is string => !!isbn))];
    const covers = isbns.length
      ? await this.prisma.editionCover.findMany({ where: { isbn: { in: isbns }, status: 'FOUND' }, select: { isbn: true, url: true } })
      : [];
    const urlOf = new Map(covers.map((c) => [c.isbn, allowedPhotoUrl(c.url)]));
    // Already cheapest first: the sort keeps that order within each of the two groups.
    for (const offer of [...offers].sort((a, b) => Number(b.language === language) - Number(a.language === language))) {
      const isbn = isbnOf.get(offer.editionId);
      const url = isbn ? urlOf.get(isbn) : null;
      if (isbn && url) return { picture: url, coverCredit: { editionId: offer.editionId, openLibraryUrl: `https://openlibrary.org/isbn/${isbn}` } };
    }
    const cheapest = offers[0];
    return { picture: (cheapest && photos.get(cheapest.listingId)?.photos[0]) ?? null, coverCredit: null };
  }

  /** Every offer of the book, in stock, ordered (`bookOffers`). */
  private offers(bookId: string): Promise<BookOffer[]> {
    return this.prisma.$queryRaw<BookOffer[]>(bookOffers(bookId));
  }

  /**
   * Each offer's pictures in order (story 04-03), in one read, each one a reader may see
   * (`allowedPhotoUrl`): its photos, then its edition's cover when its seller kept it (story
   * 15-01), and apart its table of contents (story 11-05), which the page shows last. A copy
   * listed before photos had places (the seed) shows its one photo.
   */
  private async photos(offers: BookOffer[]): Promise<Map<string, { photos: string[]; tableOfContentsUrl: string | null }>> {
    const rows = offers.length ? await this.prisma.$queryRaw<OfferPhoto[]>(offerPhotos(offers.map((o) => o.listingId))) : [];
    const byOffer = new Map<string, string[]>();
    const tocOf = new Map<string, string>();
    for (const row of rows) {
      if (row.tableOfContents) tocOf.set(row.listingId, row.url);
      else byOffer.set(row.listingId, [...(byOffer.get(row.listingId) ?? []), row.url]);
    }
    const allowed = (urls: string[]) => urls.map((url) => allowedPhotoUrl(url)).filter((url): url is string => url !== null);
    return new Map(
      offers.map((o) => {
        const toc = tocOf.get(o.listingId) ?? null;
        // `photoUrl` falls back on the kept cover (rule 2): a copy with no photo row then has none of its own.
        const own = byOffer.get(o.listingId) ?? (toc === null && o.photoUrl && o.photoUrl !== o.keptCoverUrl ? [o.photoUrl] : []);
        const urls = o.keptCoverUrl ? [...own, o.keptCoverUrl] : own;
        return [o.listingId, { photos: allowed(urls), tableOfContentsUrl: toc === null ? null : (allowed([toc])[0] ?? null) }];
      }),
    );
  }

  /**
   * « Du même rayon » for the book whose printings are at `slugs`: the rayon's rail without any of them (story 15-11), at most 8. The
   * rail is the same for every book of the rayon and language, so it is read once per 60 s per rayon and language (a burst
   * of book pages costs the database one read), under the home's time limit. The rail is extra:
   * a read that fails or stops at that limit leaves it out (logged), the page itself still
   * answers, and the rayon is not asked again for 10 s.
   */
  private async sameRayon(slugs: string[], rayon: Rayon, lang: PageLanguage): Promise<BookCardDto[]> {
    const now = Date.now();
    const key = `${rayon}:${lang}` as const;
    let memo = this.rails.get(key);
    if (!memo || now >= memo.until) {
      const fresh: { until: number; value: Promise<BookCardDto[]> } = { until: now + this.railMaxAgeMs, value: Promise.resolve([]) };
      fresh.value = this.readRail(rayon, lang).catch((error: unknown) => {
        this.logger.warn(`Rail « ${rayon} » left out: ${stoppedByTimeout(error) ? 'stopped at its time limit' : String(error)}`);
        fresh.until = Date.now() + RAIL_RETRY_MS;
        return [];
      });
      memo = fresh;
      this.rails.set(key, fresh);
    }
    return (await memo.value).filter((item) => !slugs.includes(item.slug)).slice(0, SAME_RAYON_MAX);
  }

  /**
   * Books of `rayon` (the work's, story 15-14) in stock as cards (story 04-10, A4: the same card as
   * the search), each counted over all its copies in stock; the newest copy first. Two more than the
   * rail shows, so leaving out the page's own book still fills it, even from a rail kept from before
   * two titles were joined, where the page's book is still two cards.
   */
  private async readRail(rayon: Rayon, lang: PageLanguage): Promise<BookCardDto[]> {
    // The limit and the read in one transaction (`SET LOCAL` lasts until its end), sent as a batch.
    const [, rows] = await this.prisma.$transaction([
      this.prisma.$executeRaw`SELECT set_config('statement_timeout', ${String(this.statementTimeoutMs)}, true)`,
      this.railQuery(rayon, lang),
    ]);
    return rows.map((row) => toSearchCard(row, lang));
  }

  private railQuery(rayon: Rayon, lang: PageLanguage) {
    return this.prisma.$queryRaw<BookCardRow[]>(bookCards(Prisma.sql`s."rayon" = ${rayon}::"Rayon"`, SAME_RAYON_MAX + 2, lang));
  }
}
