import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { bookIdOfSlug, CatalogCopiesService, type InStockOffer, inStockOffersOf, type ListingCopyDto } from '../catalog/public/index.js';
import { Prisma } from '../generated/prisma/client.js';
import { lockActiveAccount } from '../identity/public/index.js';
import { RequestPhotos } from '../listings/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { answersOfAnotherBook } from './answers-of-book.js';
import { decodeRequestCursor, encodeRequestCursor } from './request-cursor.js';
import { expiryOf, foundShownSince, offerFits, OPEN_MAX, REQUEST_PAGE_MAX } from './request-rules.js';
import type { CreateRequestDto, MyRequestDto, PublicRequestDto, PublicRequestsDto, RequestSupportDto, RequestTab, SupportedRequestDto } from './requests.dto.js';
import { foundFacts } from './request-sweeps.service.js';

/** The most requests « Mes demandes » lists (newest first). */
const MINE_MAX = 100;
/** The most supported requests `mine` answers (newest « moi aussi » first). */
const SUPPORTED_MAX = 100;

/** What anyone may read of a request (story 11-04): never its reader. */
const PUBLIC_SELECT = {
  id: true,
  title: true,
  author: true,
  details: true,
  city: true,
  createdAt: true,
  status: true,
  acceptedCondition: true,
  school: true,
  supportCount: true,
  foundAt: true,
  foundShops: true,
  foundPriceXaf: true,
  foundShopName: true,
  foundCondition: true,
  book: { select: { id: true, slug: true } },
  photoUrl: true,
} satisfies Prisma.BookRequestSelect;

/** The shops' answers a reader reads (theirs, or one they said « moi aussi » to): only approved shops speak to readers (decision of 01/12/2026); oldest first. */
const ANSWERS_SELECT = {
  where: { store: { status: 'APPROVED' } },
  orderBy: { createdAt: 'asc' },
  select: {
    id: true,
    priceXaf: true,
    condition: true,
    availability: true,
    copyId: true,
    createdAt: true,
    store: { select: { name: true } },
    // What says whether the answer is still of the request's book (story 15-12, `answers-of-book.ts`); never answered.
    bookId: true,
    copy: { select: { bookId: true } },
  },
} satisfies Prisma.BookRequest$answersArgs;

const MINE_SELECT = {
  ...PUBLIC_SELECT,
  expiresAt: true,
  answers: ANSWERS_SELECT,
} satisfies Prisma.BookRequestSelect;

type PublicRow = Prisma.BookRequestGetPayload<{ select: typeof PUBLIC_SELECT }>;
type MineRow = Prisma.BookRequestGetPayload<{ select: typeof MINE_SELECT }>;

const requestNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'REQUEST_NOT_FOUND', 'Cette demande n’est plus ouverte.');

/** Open for anyone to see and support: OPEN, not past its 60 days, not hidden by the owner. */
const live = (now: Date) => ({ status: 'OPEN', expiresAt: { gt: now }, hiddenAt: null }) satisfies Prisma.BookRequestWhereInput;
/** On « Trouvés »: found in the last 60 days, not hidden (older ones the daily sweep closes). */
const shownFound = (now: Date) => ({ status: 'FOUND', foundAt: { gt: foundShownSince(now) }, hiddenAt: null }) satisfies Prisma.BookRequestWhereInput;

/**
 * The reader's side of « On cherche… » (stories 11-01, 11-04): post a request, read their own with
 * the shops' answers, the public lists, « moi aussi ». Never the reader's id or name in a public answer.
 */
@Injectable()
export class ReaderRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly photos: RequestPhotos,
    private readonly copies: CatalogCopiesService,
  ) {}

  /**
   * Published at once, OPEN for 60 days. At most `OPEN_MAX` open per reader (owner decision 7):
   * the account is checked (`FOR SHARE`, as a deletion locks it), then a per-reader advisory lock
   * serialises the reader's posts, so posts at once are counted one after the other and never make
   * an eleventh (the share lock alone lets them count together).
   */
  async create(userId: string, dto: CreateRequestDto, now = new Date()): Promise<MyRequestDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      if (!(await lockActiveAccount(tx, userId))) throw new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Connectez-vous pour continuer.');
      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext('book-requests:' || ${userId}))`);
      const open = await tx.bookRequest.count({ where: { userId, ...live(now) } });
      if (open >= OPEN_MAX) throw new ApiError(HttpStatus.CONFLICT, 'TOO_MANY_OPEN_REQUESTS', `Vous avez déjà ${OPEN_MAX} demandes ouvertes.`);
      const bookId = dto.bookSlug ? await bookIdOfSlug(tx, dto.bookSlug) : null;
      if (dto.bookSlug && !bookId) throw new ApiError(HttpStatus.BAD_REQUEST, 'BOOK_NOT_FOUND', 'Ce livre est introuvable.');
      const photo = dto.photoId ? await this.photos.take(tx, userId, dto.photoId, now) : null;
      return tx.bookRequest.create({
        data: {
          userId,
          title: dto.title,
          city: dto.city,
          author: dto.author ?? null,
          details: dto.details ?? null,
          acceptedCondition: dto.acceptedCondition ?? 'ANY',
          school: dto.school ?? false,
          bookId,
          photoUploadId: photo?.uploadId ?? null,
          photoUrl: photo?.url ?? null,
          createdAt: now,
          expiresAt: expiryOf(now),
        },
        select: MINE_SELECT,
      });
    });
    return mineView(row, new Map(), new Map());
  }

  /**
   * « Mes demandes » (hidden ones left out), the reader's open requests (≤ `OPEN_MAX`, so a list
   * row of theirs never offers « moi aussi », however many older ones they have), and the requests
   * they support, open, found or closed (newest « moi aussi » first), with the open ones' ids
   * (« vous aussi »). A support stays once its request is found or closed: it can no longer be
   * withdrawn (`unsupport` answers 404), as the count is then the request's history.
   */
  async mine(userId: string, now = new Date()): Promise<{ items: MyRequestDto[]; ownOpenIds: string[]; supported: SupportedRequestDto[]; supportedIds: string[] }> {
    const [rows, open, supports] = await Promise.all([
      this.prisma.bookRequest.findMany({ where: { userId, hiddenAt: null }, orderBy: { createdAt: 'desc' }, take: MINE_MAX, select: MINE_SELECT }),
      // All of them: a request opened again after two titles were separated (story 15-12) can make them more than `OPEN_MAX`.
      this.prisma.bookRequest.findMany({ where: { userId, ...live(now) }, select: { id: true } }),
      this.prisma.requestSupport.findMany({
        where: { userId, request: { hiddenAt: null } },
        orderBy: { createdAt: 'desc' },
        take: SUPPORTED_MAX,
        select: { request: { select: MINE_SELECT } },
      }),
    ]);
    const isLive = (request: { status: string; expiresAt: Date }) =>
      request.status === 'OPEN' && request.expiresAt > now;
    // Story 11-09: the copies the shops answered with, as they are now (sold out, withdrawn), read through the catalog.
    // Read for the requests the reader supports too (review 11-09): a « moi aussi » sees the book the shops put on sale.
    const found = [...rows, ...supports.map((support) => support.request)];
    // Story 15-12: the answers that used a title separated since are not of the book asked for.
    const other = await answersOfAnotherBook(this.prisma, found.map((row) => ({ bookId: row.book?.id ?? null, answers: row.answers })));
    const ofTheBook = <R extends MineRow>(row: R): R => (other.size === 0 ? row : { ...row, answers: row.answers.filter((answer) => !other.has(answer.id)) });
    const all = found.map(ofTheBook);
    const copyIds = [...new Set(all.flatMap((row) => row.answers.flatMap((answer) => (answer.copyId ? [answer.copyId] : []))))];
    const [copies, offers] = await Promise.all([this.copies.copies(copyIds).then((list) => new Map(list.map((copy) => [copy.listingId, copy]))), this.liveOffers(all)]);
    return {
      items: rows.map((row) => mineView(ofTheBook(row), copies, offers)),
      ownOpenIds: open.map((request) => request.id),
      supported: supports.map((support) => supportedView(ofTheBook(support.request), copies, offers)),
      supportedIds: supports.filter((support) => isLive(support.request)).map((support) => support.request.id),
    };
  }

  /**
   * « Les plus demandés » (most « moi aussi » first), « Récentes » (newest first) — both the open
   * ones — and « Trouvés » (latest found first), keyset-paged. Anonymous.
   */
  async list(tab: RequestTab, city: string | undefined, rawCursor: string | undefined, limit = REQUEST_PAGE_MAX, now = new Date()): Promise<PublicRequestsDto> {
    const after = rawCursor === undefined ? null : decodeRequestCursor(rawCursor);
    if (rawCursor !== undefined && !after) throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_CURSOR', 'Cette suite de demandes n’est plus valable : rechargez la page.');
    const inCity = city ? { city: city as PublicRow['city'] } : {};
    const base: Prisma.BookRequestWhereInput = tab === 'found' ? { ...shownFound(now), ...inCity } : { ...live(now), ...inCity };
    const at = tab === 'found' ? 'foundAt' : 'createdAt';
    const ranked = tab === 'popular';
    const keyset: Prisma.BookRequestWhereInput[] = [];
    if (after) {
      // « Les plus demandés » pages on a count that moves: a request supported between two pages
      // may show twice or be skipped once. Accepted: the list is a board to browse, not an index,
      // and each page is right as of its read; the id stays the last tie-break, so no loop.
      const older: Prisma.BookRequestWhereInput = { OR: [{ [at]: { lt: after.at } }, { [at]: after.at, id: { lt: after.id } }] };
      keyset.push(ranked ? { OR: [{ supportCount: { lt: after.rank } }, { supportCount: after.rank, ...older }] } : older);
    }
    const orderBy: Prisma.BookRequestOrderByWithRelationInput[] = [...(ranked ? [{ supportCount: 'desc' as const }] : []), { [at]: 'desc' }, { id: 'desc' }];
    const [rows, found] = await Promise.all([
      this.prisma.bookRequest.findMany({ where: { AND: [base, ...keyset] }, orderBy, take: limit + 1, select: PUBLIC_SELECT }),
      this.prisma.bookRequest.count({ where: { ...shownFound(now), ...inCity } }),
    ]);
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    const nextCursor = rows.length > limit && last ? encodeRequestCursor({ rank: ranked ? last.supportCount : 0, at: (tab === 'found' ? last.foundAt : last.createdAt) ?? last.createdAt, id: last.id }) : null;
    const offers = await this.liveOffers(page);
    return { items: page.map((row) => publicView(row, offers)), nextCursor, counts: { found } };
  }

  /**
   * The offers in stock now of the books of the found requests among `rows` (story 11-09 review):
   * « Trouvé chez … » follows them, so a copy withdrawn or sold out is never announced as on sale.
   */
  private async liveOffers(rows: PublicRow[]): Promise<Map<string, InStockOffer[]>> {
    const bookIds = [...new Set(rows.flatMap((row) => (row.status === 'FOUND' && row.book ? [row.book.id] : [])))];
    return new Map(await Promise.all(bookIds.map(async (bookId) => [bookId, await inStockOffersOf(this.prisma, bookId)] as const)));
  }

  /**
   * « moi aussi »: once per reader, never on their own request, only on an open one. Idempotent:
   * the count rises with the row only. The request row is locked, so the count follows the rows.
   */
  async support(userId: string, requestId: string, now = new Date()): Promise<RequestSupportDto> {
    return this.prisma.$transaction(async (tx) => {
      const request = await this.lockLive(tx, userId, requestId, now);
      if (request.userId === userId) throw new ApiError(HttpStatus.CONFLICT, 'OWN_REQUEST', 'C’est votre propre demande.');
      const { count } = await tx.requestSupport.createMany({ data: [{ requestId, userId }], skipDuplicates: true });
      const supportCount = count === 1 ? (await tx.bookRequest.update({ where: { id: requestId }, data: { supportCount: { increment: 1 } }, select: { supportCount: true } })).supportCount : request.supportCount;
      return { supportCount, supportedByMe: true };
    });
  }

  /** « vous aussi » tapped again: the support goes, once. Idempotent. */
  async unsupport(userId: string, requestId: string, now = new Date()): Promise<RequestSupportDto> {
    return this.prisma.$transaction(async (tx) => {
      const request = await this.lockLive(tx, userId, requestId, now);
      const { count } = await tx.requestSupport.deleteMany({ where: { requestId, userId } });
      const supportCount = count === 1 ? (await tx.bookRequest.update({ where: { id: requestId }, data: { supportCount: { decrement: 1 } }, select: { supportCount: true } })).supportCount : request.supportCount;
      return { supportCount, supportedByMe: false };
    });
  }

  /**
   * The account deletion hook: no reader data remains. Their supports go and the counts drop;
   * their requests go with the shops' answers and the supports of others.
   */
  async forgetReader(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.$executeRaw(Prisma.sql`
      UPDATE "BookRequest" r SET "supportCount" = r."supportCount" - 1
      WHERE r."id" IN (SELECT s."requestId" FROM "RequestSupport" s WHERE s."userId" = ${userId}::uuid)`);
    await tx.requestSupport.deleteMany({ where: { userId } });
    await tx.bookRequest.deleteMany({ where: { userId } });
  }

  /** The supporter's account (as a deletion locks it first), then the live request, locked. */
  private async lockLive(tx: Prisma.TransactionClient, userId: string, requestId: string, now: Date) {
    if (!(await lockActiveAccount(tx, userId))) throw requestNotFound();
    const [request] = await tx.$queryRaw<Array<{ userId: string; supportCount: number }>>(Prisma.sql`
      SELECT r."userId", r."supportCount" FROM "BookRequest" r
      WHERE r."id" = ${requestId}::uuid AND r."status" = 'OPEN' AND r."hiddenAt" IS NULL
        AND r."expiresAt" > (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      FOR UPDATE`);
    if (!request) throw requestNotFound();
    return request;
  }
}

/**
 * « Trouvé chez … » of a found request: the offers of its book that still fit (its city, a condition
 * it accepts), read now (story 11-09 review); none left, no line (the request stays found). A request
 * with no book keeps what was recorded when it was found.
 */
function foundView(row: PublicRow, offers: Map<string, InStockOffer[]>): PublicRequestDto['found'] {
  if (row.status !== 'FOUND' || row.foundShops === null || row.foundPriceXaf === null) return null;
  if (!row.book) return { shops: row.foundShops, priceXaf: row.foundPriceXaf, shopName: row.foundShopName, condition: row.foundCondition, bookSlug: null };
  const fitting = (offers.get(row.book.id) ?? []).filter((offer) => offerFits(row, offer));
  if (fitting.length === 0) return null;
  const facts = foundFacts(fitting);
  return { shops: facts.foundShops, priceXaf: facts.foundPriceXaf, shopName: facts.foundShopName, condition: facts.foundCondition, bookSlug: row.book.slug };
}

function publicView(row: PublicRow, offers: Map<string, InStockOffer[]>): PublicRequestDto {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    details: row.details,
    city: row.city,
    createdAt: row.createdAt.toISOString(),
    status: row.status,
    acceptedCondition: row.acceptedCondition,
    school: row.school,
    supportCount: row.supportCount,
    found: foundView(row, offers),
    photoUrl: row.photoUrl,
  };
}

type AnswerRow = MineRow['answers'][number];

/** A shop's answer as the reader reads it (story 11-09): the copy as it is now; an answer of before reads « Prix proposé ». */
function answerView(answer: AnswerRow, copies: Map<string, ListingCopyDto>) {
  return {
    shopName: answer.store.name,
    priceXaf: answer.priceXaf,
    answeredAt: answer.createdAt.toISOString(),
    condition: answer.condition,
    availability: answer.availability,
    // An answer by a copy has its condition and no availability (CHECK availability_needs_condition), even once the copy is deleted.
    byCopy: answer.condition !== null && answer.availability === null,
    copy: answer.copyId ? (copies.get(answer.copyId.toLowerCase()) ?? null) : null,
  };
}

function mineView(row: MineRow, copies: Map<string, ListingCopyDto>, offers: Map<string, InStockOffer[]>): MyRequestDto {
  return Object.assign(publicView(row, offers), { expiresAt: row.expiresAt.toISOString(), answers: row.answers.map((answer) => answerView(answer, copies)) });
}

/** A request the reader said « moi aussi » to (review 11-09): what anyone sees, and the copies shops put on sale for it (never an answer of before, a price for its reader). */
function supportedView(row: MineRow, copies: Map<string, ListingCopyDto>, offers: Map<string, InStockOffer[]>): SupportedRequestDto {
  const answers = row.answers.map((answer) => answerView(answer, copies)).filter((answer) => answer.byCopy);
  return Object.assign(publicView(row, offers), { answers });
}
