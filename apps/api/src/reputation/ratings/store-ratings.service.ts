import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../../common/errors/api-error.js';
import { firstNameAndInitial } from '../../common/first-name-and-initial.js';
import { doualaDay } from '../../common/format.js';
import { fullRefundsAmong } from '../../disputes/public/index.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { RatingTag } from '../../generated/prisma/enums.js';
import { accountAuthors } from '../../identity/public/index.js';
import { disputeOrderLabels } from '../../orders/public/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { approvedShopBySlug, ownApprovedOrSuspendedShop } from '../../shops/public/index.js';
import { RATING_RULES, shopSummary, tagCounts } from './rating-rules.js';
import type { PublicRatingDto, ReceivedTagsDto, SellerRatingDto, SellerRatingsDto, StoreRatingsDto } from './ratings.dto.js';
import { ratingNotFound } from './ratings.service.js';

export const RATINGS_PAGE = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const storeNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'STORE_NOT_FOUND', 'Cette boutique est introuvable.');
const badCursor = () => new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Cette page n’existe pas.');

type Comment = { id: string; readerId: string; orderId: string; stars: number; comment: string; publishAt: Date; reply: string | null };
type Totals = { raters: number; total: number; wellPacked: number; onTime: number; asDescribed: number };
type Row = Totals & { [K in keyof Comment]: Comment[K] | null };

/** The cursor is the last row's id, base64url: it says nothing of the instant it was published. */
const encodeCursor = (id: string) => Buffer.from(id).toString('base64url');
function decodeCursor(cursor: string): string {
  const id = Buffer.from(cursor, 'base64url').toString('utf8');
  if (!UUID.test(id)) throw badCursor();
  return id;
}

/**
 * What is read of the ratings (story 18-04): a shop's, for the public and for itself, and the tags
 * a reader received. One reader counts once per shop, with their latest published rating; hiding
 * acts after that choice, so an older comment never comes back in a hidden one's place.
 */
@Injectable()
export class StoreRatingsService {
  constructor(private readonly prisma: PrismaService) {}

  /** `GET /v1/stores/{slug}/ratings`: an approved shop's only. */
  async publicRatings(slug: string, cursor?: string): Promise<StoreRatingsDto> {
    const shop = await approvedShopBySlug(this.prisma, slug);
    if (!shop) throw storeNotFound();
    const page = await this.page(shop.id, cursor);
    return { ...page, items: page.items.map(({ orderId: _orderId, ...item }) => item) };
  }

  /** `GET /v1/seller/ratings`: the public content of the caller's own shop, each with its order's ref. */
  async sellerRatings(userId: string, cursor?: string): Promise<SellerRatingsDto> {
    const shop = await ownApprovedOrSuspendedShop(this.prisma, userId);
    const page = await this.page(shop.id, cursor);
    return { ...page, items: await this.withRefs(page.items) };
  }

  /** One published comment of the shop, as its list shows it (after an answer). */
  async sellerRating(storeId: string, id: string): Promise<SellerRatingDto> {
    const row = await this.prisma.rating.findFirst({
      where: { id, storeId, side: 'READER' },
      select: { id: true, readerId: true, orderId: true, stars: true, comment: true, publishAt: true, reply: true },
    });
    if (!row?.comment || row.stars === null) throw ratingNotFound();
    const [{ raters }] = await this.prisma.$queryRaw<[{ raters: number }]>`
      SELECT count(DISTINCT "readerId")::int AS "raters" FROM "Rating"
      WHERE "storeId" = ${storeId}::uuid AND "side" = 'READER' AND "publishAt" <= ${new Date()}`;
    const [item] = await this.withRefs(await this.present([{ ...row, stars: row.stars, comment: row.comment }], raters >= RATING_RULES.showFrom));
    return item!;
  }

  /** `GET /v1/me/ratings/received`: the tags of the latest rating of each shop, from 3 shops on. */
  async received(userId: string): Promise<ReceivedTagsDto> {
    const rows = await this.prisma.$queryRaw<{ tags: string[] }[]>`
      SELECT DISTINCT ON ("storeId") "tags"::text[] AS "tags" FROM "Rating"
      WHERE "readerId" = ${userId}::uuid AND "side" = 'SHOP' AND "publishAt" <= ${new Date()}
      ORDER BY "storeId", "createdAt" DESC, "id" DESC`;
    if (rows.length < RATING_RULES.showFrom) return { tags: null };
    return { tags: tagCounts((tag) => rows.filter((row) => row.tags.includes(tag)).length) };
  }

  /** The numbers of every reader's latest rating and one page of their comments, in one read. */
  private async page(storeId: string, cursor?: string) {
    const after = cursor === undefined ? null : decodeCursor(cursor);
    const rows = await this.prisma.$queryRaw<Row[]>(Prisma.sql`
      WITH last AS (
        SELECT DISTINCT ON (r."readerId") r."id", r."readerId", r."orderId", r."stars", r."tags", r."comment", r."publishAt", r."reply", r."hiddenAt"
        FROM "Rating" r
        WHERE r."storeId" = ${storeId}::uuid AND r."side" = 'READER' AND r."publishAt" <= ${new Date()}
        ORDER BY r."readerId", r."createdAt" DESC, r."id" DESC
      ), totals AS (
        SELECT count(*)::int AS "raters", coalesce(sum("stars"), 0)::int AS "total",
          count(*) FILTER (WHERE 'WELL_PACKED' = ANY("tags"))::int AS "wellPacked",
          count(*) FILTER (WHERE 'ON_TIME' = ANY("tags"))::int AS "onTime",
          count(*) FILTER (WHERE 'AS_DESCRIBED' = ANY("tags"))::int AS "asDescribed"
        FROM last
      ), page AS (
        SELECT "id", "readerId", "orderId", "stars", "comment", "publishAt", "reply" FROM last
        WHERE "comment" IS NOT NULL AND "hiddenAt" IS NULL
        ${after ? Prisma.sql`AND ("publishAt", "id") < (SELECT c."publishAt", c."id" FROM "Rating" c WHERE c."id" = ${after}::uuid AND c."storeId" = ${storeId}::uuid)` : Prisma.empty}
        ORDER BY "publishAt" DESC, "id" DESC
        LIMIT ${RATINGS_PAGE + 1}
      )
      SELECT totals.*, page.* FROM totals LEFT JOIN page ON TRUE ORDER BY page."publishAt" DESC, page."id" DESC`);
    const totals = rows[0]!;
    const comments = rows.filter((row): row is Row & Comment => row.id !== null);
    const shown = comments.slice(0, RATINGS_PAGE);
    const summary = shopSummary(totals.total, totals.raters);
    const counts: Partial<Record<RatingTag, number>> = { WELL_PACKED: totals.wellPacked, ON_TIME: totals.onTime, AS_DESCRIBED: totals.asDescribed };
    return {
      summary,
      tags: summary ? tagCounts((tag) => counts[tag] ?? 0) : [],
      items: await this.present(shown, summary !== null),
      next: comments.length > RATINGS_PAGE ? encodeCursor(shown.at(-1)!.id) : null,
    };
  }

  /** The names and refunds of one page; no stars under 3 readers. */
  private async present(comments: Comment[], withStars: boolean): Promise<(PublicRatingDto & { orderId: string })[]> {
    const authors = await accountAuthors(this.prisma, comments.map((row) => row.readerId));
    const refunded = await fullRefundsAmong(this.prisma, comments.map((row) => row.orderId));
    return comments.map((row) => {
      const author = authors.get(row.readerId);
      const deleted = !author || author.deleted;
      return {
        id: row.id,
        orderId: row.orderId,
        author: deleted ? null : firstNameAndInitial(author.name),
        authorDeleted: deleted,
        stars: withStars ? row.stars : null,
        comment: row.comment,
        at: doualaDay(row.publishAt),
        reply: row.reply,
        refundGranted: refunded.has(row.orderId),
      };
    });
  }

  private async withRefs(items: (PublicRatingDto & { orderId: string })[]): Promise<SellerRatingDto[]> {
    const labels = await disputeOrderLabels(this.prisma, items.map((item) => item.orderId));
    return items.map(({ orderId, ...item }) => ({ ...item, orderRef: labels.get(orderId)!.ref }));
  }
}
