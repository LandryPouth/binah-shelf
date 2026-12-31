import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { claimedTitles, IsbnFactsService, isbn13Of, referenceDecided } from '../../catalog/public/index.js';
import { ApiError } from '../../common/errors/api-error.js';
import { listingRemoved } from '../../common/errors/listing-removed.js';
import { invalidFields } from '../../common/errors/validation.js';
import { ImageHost } from '../../common/images/image-host.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { SessionUser } from '../../identity/public/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ownApprovedShop, ownShop, ownUnsuspendedShop } from '../../shops/public/index.js';
import { type AfterCommit, CopyPublishedHooks, type DraftForRequest } from '../copy-published-hooks.js';
import { CoverCandidates } from '../covers/cover-candidates.service.js';
import { copyPictures, coverCount, coverCountOfIsbn } from '../covers/edition-covers.service.js';
import { ATTACH_WITHIN_MS, destroyDiscarded, mainChoice, TABLE_OF_CONTENTS } from '../listing-photos.js';
import { listingNotFound, MyListingsService } from '../my-listings.service.js';
import { CreateListingDto, type MyListingDto, UpdateListingDto } from '../seller-listings.dto.js';
import { lostARace, retriedOnRace, SellerListingsService } from '../seller-listings.service.js';
import type { CoverCount } from '../listing-photos.js';
import { createBodyOf, type DraftBook, type DraftContent, draftFieldErrors, missingFor, type MissingCode, picturesBefore } from './draft-rules.js';
import type { DraftDto, DraftSummaryDto, SaveDraftDto } from './drafts.dto.js';

type Tx = Prisma.TransactionClient;

/** Open drafts a shop may hold at once, new copies and changes alike (story 15-06). */
export const DRAFTS_MAX = 100;

export const draftNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'DRAFT_NOT_FOUND', 'Ce brouillon est introuvable dans votre boutique.');
const draftLimit = () =>
  new ApiError(HttpStatus.CONFLICT, 'DRAFT_LIMIT', `Vous avez déjà ${DRAFTS_MAX} brouillons ouverts : publiez-en ou supprimez-en avant d’en commencer un autre.`);
const draftChanged = (draft: DraftDto) =>
  new ApiError(HttpStatus.CONFLICT, 'DRAFT_CHANGED', 'Ce brouillon a été modifié ailleurs : la dernière version est affichée.', { draft });
const draftIncomplete = (missing: MissingCode[]) =>
  new ApiError(HttpStatus.CONFLICT, 'DRAFT_INCOMPLETE', 'Ce brouillon n’est pas complet.', { missing });
/** Story 11-05: the table of contents is no photo of the list, and a change keeps or drops the copy's own, never adds one. */
const tableOfContentsRefused = (rule: 'notAmongPhotos' | 'newCopyOnly') =>
  new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Certaines informations envoyées sont invalides.', [{ field: 'tableOfContentsUploadId', rules: [rule] }]);
const photosUnavailable = () =>
  new ApiError(HttpStatus.BAD_REQUEST, 'PHOTO_NOT_AVAILABLE', 'Une des photos n’est plus disponible. Retirez-la et envoyez-la de nouveau.');

const DRAFT_ROW = { listing: { select: { status: true, description: true, editionId: true, useEditionCover: true, photos: { select: { id: true } } } } } satisfies Prisma.ListingDraftInclude;
type DraftRow = Prisma.ListingDraftGetPayload<{ include: typeof DRAFT_ROW }>;

/** How recent an untouched draft is given again by « Ajouter un livre » (a double tap, a reload). */
export const DRAFT_REUSE_MS = 10_000;

const BOOK_KEYS = ['title', 'author', 'publisher', 'publishedYear', 'isbn', 'language', 'rayon', 'pages'] as const;

/** The draft as stored: its table of contents (11-05) is held among `photoUploadIds`, the last, so the photo cleanup keeps it. */
function contentOf(row: DraftRow): DraftContent {
  const toc = row.tableOfContentsUploadId && row.photoUploadIds.includes(row.tableOfContentsUploadId) ? row.tableOfContentsUploadId : null;
  return {
    book: (row.book ?? {}) as DraftBook,
    fromEditionId: row.fromEditionId,
    copy: (row.copy ?? {}) as DraftContent['copy'],
    photoUploadIds: row.photoUploadIds.filter((uploadId) => uploadId !== toc),
    mainUploadId: row.mainUploadId,
    tableOfContentsUploadId: toc,
    useEditionCover: row.useEditionCover,
    otherTitle: (row.otherTitle ?? null) as DraftContent['otherTitle'],
  };
}

/** `patch` over `base`: each key sent replaces (null clears), the others stay. */
function merged<T extends object>(base: T, patch: T | undefined): T {
  if (!patch) return base;
  const sent = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));
  return { ...base, ...sent };
}

/** A value of the book as typed, compared as stored: trimmed text, an ISBN as its 13 digits, none as null. */
function comparable(key: (typeof BOOK_KEYS)[number], value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') return value;
  const text = value.trim();
  if (!text) return null;
  return key === 'isbn' ? (isbn13Of(text) ?? text) : text;
}

/**
 * The draft's field errors. A change keeps the copy's description as it was saved: a text saved
 * before the contact-details guard (14-02) is refused only once the seller edits it, as before.
 */
function errorsOf(row: DraftRow, content: DraftContent) {
  const errors = draftFieldErrors(content);
  return keptDescription(row, content) ? errors.filter((error) => error.field !== 'description') : errors;
}

/** A change whose description is the copy's own, untouched. */
const keptDescription = (row: DraftRow, content: DraftContent) =>
  row.listing !== null && (content.copy.description ?? '').trim() === (row.listing.description ?? '').trim();

/** `body` as `cls`, checked with every rule of the route (whitelist included); else 400 `VALIDATION_FAILED`. */
function checked<T extends object>(cls: new () => T, body: object): T {
  const dto = plainToInstance(cls, body);
  const errors = validateSync(dto, { whitelist: true, forbidNonWhitelisted: true, validationError: { target: true, value: false } });
  if (errors.length) throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Certaines informations envoyées sont invalides.', invalidFields(errors));
  return dto;
}

/**
 * The studio's drafts (story 15-06): a copy written as it is typed, private to its shop, until
 * « Publier » applies it with today's create or update rules and deletes it, in one transaction.
 * Saves and deletes need the caller's shop, whatever its status but suspended (a change asked keeps
 * its typing; a suspended shop writes nothing, story 10-03); creating, opening a copy's draft and
 * publishing need it approved; reads need only a shop. Another shop's draft answers 404 as an unknown
 * one. A draft's row is locked (`FOR UPDATE`) by each write, so saves are served one after the other
 * and a save from an older revision is 409 `DRAFT_CHANGED`.
 */
@Injectable()
export class DraftsService {
  private readonly logger = new Logger(DraftsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly images: ImageHost,
    private readonly listings: SellerListingsService,
    private readonly mine: MyListingsService,
    private readonly facts: IsbnFactsService,
    private readonly published: CopyPublishedHooks,
    private readonly covers: CoverCandidates,
  ) {}

  /**
   * « Ajouter un livre »: an empty draft of a new copy. The caller's newest draft never saved
   * (revision 1, nothing typed) and opened in the last `DRAFT_REUSE_MS` is given again instead: a
   * double tap or a reload is one draft, and « À compléter » never fills with empty « Sans titre »
   * rows; two tabs opened apart are two drafts, never one book typed over another (review round 2 P3).
   */
  create(user: SessionUser): Promise<DraftDto> {
    return this.prisma.$transaction(async (tx) => {
      const shop = await ownApprovedShop(tx, user.id);
      await this.lockShopDrafts(tx, shop.id);
      const untouched = await tx.listingDraft.findFirst({
        where: { storeId: shop.id, createdBy: user.id, listingId: null, revision: 1, createdAt: { gte: new Date(Date.now() - DRAFT_REUSE_MS) } },
        orderBy: { createdAt: 'desc' },
        include: DRAFT_ROW,
      });
      if (untouched) return this.toDto(tx, untouched);
      await this.roomFor(tx, shop.id);
      // The edition's cover is kept unless the seller unticks it (story 15-01), as the form did: it counts only once found.
      const row = await tx.listingDraft.create({ data: { storeId: shop.id, createdBy: user.id, useEditionCover: true }, include: DRAFT_ROW });
      return this.toDto(tx, row);
    });
  }

  /** « Modifier » the copy `listingId`: its open draft, else a new one filled with the copy as it is. */
  openForListing(user: SessionUser, listingId: string): Promise<DraftDto> {
    return this.prisma.$transaction(async (tx) => {
      const shop = await ownApprovedShop(tx, user.id);
      await this.lockShopDrafts(tx, shop.id);
      const open = await tx.listingDraft.findFirst({ where: { listingId, storeId: shop.id }, include: DRAFT_ROW });
      // A copy the owner removed (story 10-04): the studio never opens on it; its open draft is kept as it is.
      if (open?.listing?.status === 'REMOVED') throw listingRemoved();
      if (open) return this.toDto(tx, open);
      const copy = await tx.listing.findFirst({
        where: { id: listingId, storeId: shop.id },
        select: {
          id: true,
          status: true,
          editionId: true,
          condition: true,
          priceXaf: true,
          description: true,
          sellerRef: true,
          useEditionCover: true,
          book: { select: { title: true, author: true, language: true, rayon: true } },
          edition: { select: { publisher: true, publishedYear: true, isbn: true, pages: true } },
          photos: { orderBy: { position: 'asc' }, select: { uploadId: true, isMain: true, kind: true } },
        },
      });
      if (!copy) throw listingNotFound();
      if (copy.status === 'REMOVED') throw listingRemoved();
      await this.roomFor(tx, shop.id);
      const otherTitle = (await claimedTitles(tx, [copy.id])).get(copy.id) ?? null;
      const row = await tx.listingDraft.create({
        data: {
          storeId: shop.id,
          createdBy: user.id,
          listingId: copy.id,
          book: { ...copy.book, ...copy.edition },
          fromEditionId: copy.editionId,
          copy: { condition: copy.condition, priceXaf: copy.priceXaf, description: copy.description, sellerRef: copy.sellerRef },
          photoUploadIds: copy.photos.map((photo) => photo.uploadId),
          mainUploadId: copy.photos.find((photo) => photo.isMain)?.uploadId ?? null,
          tableOfContentsUploadId: copy.photos.find((photo) => photo.kind === TABLE_OF_CONTENTS)?.uploadId ?? null,
          useEditionCover: copy.useEditionCover,
          otherTitle: otherTitle ?? Prisma.DbNull,
        },
        include: DRAFT_ROW,
      });
      return this.toDto(tx, row);
    });
  }

  /** One draft of the caller's shop. */
  one(user: SessionUser, id: string): Promise<DraftDto> {
    return this.prisma.$transaction(async (tx) => {
      const shop = await ownShop(tx, user.id);
      const row = await tx.listingDraft.findFirst({ where: { id, storeId: shop.id }, include: DRAFT_ROW });
      if (!row) throw draftNotFound();
      return this.toDto(tx, row);
    });
  }

  /** « À compléter »: the shop's open drafts, last saved first. */
  list(user: SessionUser): Promise<DraftSummaryDto[]> {
    return this.prisma.$transaction(async (tx) => {
      const shop = await ownShop(tx, user.id);
      const rows = await tx.listingDraft.findMany({ where: { storeId: shop.id }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], include: DRAFT_ROW });
      const photos = await this.photosOf(tx, rows.flatMap((row) => row.photoUploadIds));
      const items: DraftSummaryDto[] = [];
      for (const row of rows) {
        const stored = contentOf(row);
        // As `liveContent`: a table of contents no longer READY is left out (`photos` holds only READY uploads).
        const content = stored.tableOfContentsUploadId && !photos.has(stored.tableOfContentsUploadId) ? { ...stored, tableOfContentsUploadId: null } : stored;
        const main = content.mainUploadId ?? content.photoUploadIds.find((uploadId) => photos.has(uploadId));
        items.push({
          id: row.id,
          listingId: row.listingId,
          title: content.book.title?.trim() || null,
          photoUrl: (main && photos.get(main)) ?? null,
          missing: await this.missingOf(tx, row, content, errorsOf(row, content)),
          updatedAt: row.updatedAt.toISOString(),
        });
      }
      return items;
    });
  }

  /** A save as typed: the fields sent, from the revision `dto.revision`; answers the draft with its next revision. */
  save(user: SessionUser, id: string, dto: SaveDraftDto): Promise<DraftDto> {
    return this.prisma.$transaction(async (tx) => {
      const shop = await ownUnsuspendedShop(tx, user.id);
      const row = await this.lock(tx, shop.id, id);
      // A change of a copy the owner removed (story 10-04): nothing saved, the draft kept as it was.
      if (row.listing?.status === 'REMOVED') throw listingRemoved();
      if (row.revision !== dto.revision) throw draftChanged(await this.toDto(tx, row));
      const content = await this.liveContent(tx, row);
      const photos = dto.photoUploadIds ?? content.photoUploadIds;
      // Story 11-05: the table of contents, held last among the draft's uploads.
      const toc = dto.tableOfContentsUploadId === undefined ? content.tableOfContentsUploadId : dto.tableOfContentsUploadId;
      if (toc && photos.includes(toc)) throw tableOfContentsRefused('notAmongPhotos');
      if (toc && row.listingId !== null && toc !== content.tableOfContentsUploadId) throw tableOfContentsRefused('newCopyOnly');
      // A change keeps the copy's own table of contents apart: never among its photos, where it would count as the required one.
      if (row.listingId !== null && dto.photoUploadIds !== undefined && (await this.ownTableOfContentsAmong(tx, row.listingId, photos))) {
        throw tableOfContentsRefused('notAmongPhotos');
      }
      const photoUploadIds = toc ? [...photos, toc] : photos;
      if (dto.photoUploadIds !== undefined || dto.tableOfContentsUploadId !== undefined) await this.checkNewPhotos(tx, shop.id, row, photoUploadIds);
      // The main photo stays while its photo does; a new choice must be one of them (15-02).
      const mainUploadId = mainChoice(photoUploadIds, dto.mainUploadId, content.mainUploadId);
      const otherTitle = dto.otherTitle === undefined ? content.otherTitle : dto.otherTitle === null ? null : merged({}, { ...dto.otherTitle });
      const saved = await tx.listingDraft.update({
        where: { id },
        data: {
          book: merged(content.book, dto.book && { ...dto.book }),
          copy: merged(content.copy, dto.copy && { ...dto.copy }),
          ...(dto.fromEditionId !== undefined && { fromEditionId: dto.fromEditionId }),
          // A change of a copy answers no request (story 11-09): only a new copy's draft keeps one.
          ...(dto.requestId !== undefined && row.listingId === null && { requestId: dto.requestId }),
          photoUploadIds,
          mainUploadId,
          tableOfContentsUploadId: toc,
          ...(dto.useEditionCover !== undefined && { useEditionCover: dto.useEditionCover }),
          otherTitle: otherTitle ?? Prisma.DbNull,
          ...(dto.isbnLookup !== undefined && { isbnLookup: dto.isbnLookup ? { status: dto.isbnLookup.status, source: dto.isbnLookup.source ?? null } : Prisma.DbNull }),
          revision: { increment: 1 },
        },
        include: DRAFT_ROW,
      });
      return this.toDto(tx, saved);
    });
  }

  /**
   * « Publier »: the draft applied in one transaction, then deleted. A new copy is created published
   * with the create's rules; a change is applied with the update's rules, and a draft or withdrawn
   * copy is published with it. A draft still missing anything is 409 `DRAFT_INCOMPLETE`, nothing
   * written. Races lost on every run (another shop writing the same book) are 409 `REFERENCE_DECIDED`.
   */
  async publish(user: SessionUser, id: string, acceptLanguage?: string): Promise<MyListingDto> {
    // The draft's ISBN, never looked up, is looked up first, outside the transaction: the lock reads its facts inside (story 15-07).
    // Only the shop's own draft (review P1: another shop's id asks no source; the transaction then answers 404).
    const shop = await this.prisma.$transaction((tx) => ownApprovedShop(tx, user.id));
    const typed = await this.prisma.listingDraft.findFirst({ where: { id, storeId: shop.id }, select: { book: true } });
    const isbn = (typed?.book as { isbn?: unknown } | undefined)?.isbn;
    if (typed) await this.facts.prepare(typeof isbn === 'string' ? isbn : null, { accountId: user.id, storeId: shop.id });
    const prepared = typeof isbn === 'string' ? isbn13Of(isbn) : null;
    let discarded: string[] = [];
    let after: AfterCommit[] = [];
    let listingId: string;
    try {
      listingId = await retriedOnRace(this.prisma, async (tx) => {
        discarded = [];
        after = [];
        const shop = await ownApprovedShop(tx, user.id);
        const row = await this.lock(tx, shop.id, id);
        // A change of a copy the owner removed (story 10-04): never published; `applyDraft` refuses it too, under the copy's lock.
        if (row.listing?.status === 'REMOVED') throw listingRemoved();
        const content = await this.liveContent(tx, row);
        // Review round 2 (P2): the draft saved meanwhile with another ISBN, one the lookup above never
        // asked about and nothing covers yet, would be written unchecked: 409 DRAFT_CHANGED, the
        // studio shows the draft as it now is and « Publier » again looks it up first.
        const now13 = content.book.isbn ? isbn13Of(content.book.isbn) : null;
        if (now13 && now13 !== prepared && !(await this.coveredIsbn(tx, now13))) throw draftChanged(await this.toDto(tx, row));
        const missing = await this.missingOf(tx, row, content, errorsOf(row, content));
        if (missing.length) throw draftIncomplete(missing);
        // An edition deleted meanwhile: the hint is dropped, the book is resolved from what was typed.
        const hint = content.fromEditionId && (await tx.bookEdition.findUnique({ where: { id: content.fromEditionId }, select: { id: true } })) ? content.fromEditionId : null;
        const held = [...content.photoUploadIds, ...(content.tableOfContentsUploadId ? [content.tableOfContentsUploadId] : [])];
        let published: string;
        if (row.listingId === null) {
          const dto = checked(CreateListingDto, createBodyOf({ ...content, fromEditionId: hint }));
          const copy = await this.listings.createCopy(tx, user, dto, acceptLanguage, held);
          published = copy.id;
          // Story 11-09: a draft opened by « Je l'ai » answers its request with this copy, in the same transaction.
          if (row.requestId) {
            const { bookId } = await tx.listing.findUniqueOrThrow({ where: { id: copy.id }, select: { bookId: true } });
            after = await this.published.run(tx, {
              requestId: row.requestId,
              listingId: copy.id,
              bookId,
              storeId: shop.id,
              userId: user.id,
              condition: dto.condition,
              priceXaf: dto.priceXaf,
            });
          }
        } else {
          const dto = checked(UpdateListingDto, await this.changeOf(tx, row.listingId, { ...content, fromEditionId: hint }, row));
          discarded = await this.mine.applyDraft(tx, user, shop.id, row.listingId, dto, acceptLanguage, held);
          published = row.listingId;
        }
        await tx.listingDraft.delete({ where: { id } });
        return published;
      });
    } catch (error) {
      if (lostARace(error)) throw referenceDecided();
      throw error;
    }
    await this.destroy(discarded);
    // Story 15-08: the copy published keeping the box promotes its held cover, after the commit (never from a draft).
    this.covers.afterPublishOf(listingId);
    // After the commit, without waiting: what the request's readers are sent never fails the publish.
    for (const work of after) work();
    return this.mine.one(user, listingId);
  }

  /**
   * « Abandonner les modifications » (a change: the copy is untouched) or « Supprimer le brouillon »
   * (a new copy): the draft goes, and the uploads it alone held are destroyed.
   */
  async remove(user: SessionUser, id: string): Promise<void> {
    const freed = await this.prisma.$transaction(async (tx) => {
      const shop = await ownUnsuspendedShop(tx, user.id);
      const row = await this.lock(tx, shop.id, id);
      await tx.listingDraft.delete({ where: { id } });
      if (row.photoUploadIds.length === 0) return [];
      const uploads = await tx.$queryRaw<Array<{ id: string; publicId: string }>>(Prisma.sql`
        SELECT u."id", u."publicId" FROM "PhotoUpload" u
        WHERE u."id" IN (${Prisma.join(row.photoUploadIds.map((uploadId) => Prisma.sql`${uploadId}::uuid`))})
          AND u."storeId" = ${shop.id}::uuid
          AND NOT EXISTS (SELECT 1 FROM "ListingPhoto" p WHERE p."uploadId" = u."id")
          AND NOT EXISTS (SELECT 1 FROM "ListingDraft" d WHERE d."photoUploadIds" @> ARRAY[u."id"])
        FOR UPDATE`);
      if (uploads.length === 0) return [];
      await tx.photoUpload.updateMany({ where: { id: { in: uploads.map((upload) => upload.id) } }, data: { status: 'DISCARDED', discardedAt: new Date() } });
      return uploads.map((upload) => upload.publicId);
    });
    await this.destroy(freed);
  }

  /** Whether an edition or a stored answer of the source already covers `isbn13`: the publish's lock reads it, no lookup needed. */
  private async coveredIsbn(tx: Tx, isbn13: string): Promise<boolean> {
    if (await tx.bookEdition.findUnique({ where: { isbn: isbn13 }, select: { id: true } })) return true;
    return (await tx.isbnFacts.findUnique({ where: { isbn: isbn13 }, select: { isbn: true } })) !== null;
  }

  /** The update body that turns the copy `listingId` into `content`: the book only when it changed, the other title only when it changed. */
  private async changeOf(tx: Tx, listingId: string, content: DraftContent, row: DraftRow): Promise<Record<string, unknown>> {
    const copy = await tx.listing.findUniqueOrThrow({
      where: { id: listingId },
      select: {
        book: { select: { title: true, author: true, language: true, rayon: true } },
        edition: { select: { publisher: true, publishedYear: true, isbn: true, pages: true } },
      },
    });
    const current: Record<string, unknown> = { ...copy.book, ...copy.edition };
    const body = createBodyOf(content);
    const bookChanged = BOOK_KEYS.some((key) => comparable(key, content.book[key]) !== comparable(key, current[key]));
    const claimed = (await claimedTitles(tx, [listingId])).get(listingId) ?? null;
    const wanted = (body.otherTitle as { title: string; language: string } | undefined) ?? null;
    const titleChanged = wanted?.title.trim() !== claimed?.title || (wanted?.language ?? null) !== (claimed?.language ?? null);
    const text = (value: string | null | undefined) => (value?.trim() ? value : null);
    return {
      ...(bookChanged && { book: body.book, ...(content.fromEditionId && { fromEditionId: content.fromEditionId }) }),
      ...((bookChanged || titleChanged) && { otherTitle: wanted }),
      condition: content.copy.condition,
      priceXaf: content.copy.priceXaf,
      ...(!keptDescription(row, content) && { description: text(content.copy.description) }),
      sellerRef: text(content.copy.sellerRef),
      // The copy's own table of contents stays marked while it stays (11-05).
      photoUploadIds: [...content.photoUploadIds, ...(content.tableOfContentsUploadId ? [content.tableOfContentsUploadId] : [])],
      mainUploadId: content.mainUploadId,
      useEditionCover: content.useEditionCover,
    };
  }

  /** The draft `id` of the shop `storeId`, locked `FOR UPDATE`; else 404. */
  private async lock(tx: Tx, storeId: string, id: string): Promise<DraftRow> {
    const [row] = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT "id" FROM "ListingDraft" WHERE "id" = ${id}::uuid AND "storeId" = ${storeId}::uuid FOR UPDATE`);
    if (!row) throw draftNotFound();
    return tx.listingDraft.findUniqueOrThrow({ where: { id }, include: DRAFT_ROW });
  }

  /** The shop's drafts are opened one at a time, so the count below holds and a copy gets one open change. */
  private async lockShopDrafts(tx: Tx, storeId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`listing-draft:${storeId}`}))`;
  }

  /** 409 `DRAFT_LIMIT` once the shop holds `DRAFTS_MAX` open drafts. */
  private async roomFor(tx: Tx, storeId: string): Promise<void> {
    await this.lockShopDrafts(tx, storeId);
    if ((await tx.listingDraft.count({ where: { storeId } })) >= DRAFTS_MAX) throw draftLimit();
  }

  /**
   * The photos a save adds (not held by this draft yet, not the changed copy's own): ready uploads of
   * the shop, recent (the cleanup's margin, as a create), on no listing and in no other draft; else
   * 400 `PHOTO_NOT_AVAILABLE`. Locked for the transaction, as a create locks them.
   */
  private async checkNewPhotos(tx: Tx, storeId: string, row: DraftRow, uploadIds: string[]): Promise<void> {
    const own = row.listingId ? (await tx.listingPhoto.findMany({ where: { listingId: row.listingId }, select: { uploadId: true } })).map((photo) => photo.uploadId) : [];
    const added = uploadIds.filter((uploadId) => !row.photoUploadIds.includes(uploadId) && !own.includes(uploadId));
    if (added.length === 0) return;
    const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT u."id" FROM "PhotoUpload" u
      WHERE u."id" IN (${Prisma.join(added.map((uploadId) => Prisma.sql`${uploadId}::uuid`))})
        AND u."storeId" = ${storeId}::uuid
        AND u."status" = 'READY'
        AND u."createdAt" > ${new Date(Date.now() - ATTACH_WITHIN_MS)}
        AND NOT EXISTS (SELECT 1 FROM "ListingPhoto" p WHERE p."uploadId" = u."id")
        AND NOT EXISTS (SELECT 1 FROM "ListingDraft" d WHERE d."id" <> ${row.id}::uuid AND d."photoUploadIds" @> ARRAY[u."id"])
      FOR UPDATE`);
    if (rows.length !== added.length) throw photosUnavailable();
  }

  /** The URLs of the ready uploads among `uploadIds`. */
  /**
   * The draft as it stands: a table of contents whose upload is no longer READY (thrown away before the
   * save that dropped it landed) is left out, so it neither counts nor blocks publishing unseen.
   */
  private async liveContent(tx: Tx, row: DraftRow): Promise<DraftContent> {
    const content = contentOf(row);
    const toc = content.tableOfContentsUploadId;
    if (!toc) return content;
    const ready = await tx.photoUpload.count({ where: { id: toc, status: 'READY' } });
    return ready ? content : { ...content, tableOfContentsUploadId: null };
  }

  /** Whether the copy's own table of contents is among `uploadIds`. */
  private async ownTableOfContentsAmong(tx: Tx, listingId: string, uploadIds: string[]): Promise<boolean> {
    if (uploadIds.length === 0) return false;
    return (await tx.listingPhoto.count({ where: { listingId, kind: TABLE_OF_CONTENTS, uploadId: { in: uploadIds } } })) > 0;
  }

  private async photosOf(tx: Tx, uploadIds: string[]): Promise<Map<string, string>> {
    if (uploadIds.length === 0) return new Map();
    const rows = await tx.photoUpload.findMany({ where: { id: { in: uploadIds }, status: 'READY' }, select: { id: true, publicId: true, version: true } });
    return new Map(rows.map((row) => [row.id, this.images.url(row.publicId, Number(row.version))]));
  }

  /**
   * Whether the edition's cover counts as a picture (15-01): the ISBN typed, else the suggestion
   * tapped, has a FOUND cover, in the catalogue or held after its background fetch (15-08).
   */
  /** Where the draft's kept cover stands (`CoverCount`), as the publish counts it; not kept: NONE. */
  private async cover(tx: Tx, content: DraftContent): Promise<CoverCount> {
    if (!content.useEditionCover) return 'NONE';
    const isbn = content.book.isbn ? isbn13Of(content.book.isbn) : null;
    if (isbn) return coverCountOfIsbn(tx, isbn);
    return content.fromEditionId ? coverCount(tx, content.fromEditionId, true) : 'NONE';
  }

  /** `missingFor` of the draft `row`, against the pictures its copy counts now (a change). */
  private async missingOf(tx: Tx, row: DraftRow, content: DraftContent, errors: ReturnType<typeof errorsOf>): Promise<MissingCode[]> {
    const cover = await this.cover(tx, content);
    const { listing } = row;
    const before = listing ? await picturesBefore(content, cover, () => copyPictures(tx, listing)) : 0;
    return missingFor(content, errors, cover, before);
  }

  private async toDto(tx: Tx, row: DraftRow): Promise<DraftDto> {
    const content = await this.liveContent(tx, row);
    const errors = errorsOf(row, content);
    const toc = content.tableOfContentsUploadId;
    const urls = await this.photosOf(tx, [...content.photoUploadIds, ...(toc ? [toc] : [])]);
    return {
      id: row.id,
      listingId: row.listingId,
      listingStatus: row.listing?.status ?? null,
      revision: row.revision,
      book: content.book,
      fromEditionId: content.fromEditionId,
      requestId: row.requestId,
      request: await this.requestOf(tx, row, content),
      copy: content.copy,
      photos: content.photoUploadIds.filter((uploadId) => urls.has(uploadId)).map((uploadId) => ({ id: uploadId, url: urls.get(uploadId)! })),
      mainUploadId: content.mainUploadId,
      tableOfContents: toc && urls.has(toc) ? { id: toc, url: urls.get(toc)! } : null,
      useEditionCover: content.useEditionCover,
      otherTitle: content.otherTitle,
      isbnLookup: (row.isbnLookup as DraftDto['isbnLookup']) ?? null,
      missing: await this.missingOf(tx, row, content, errors),
      errors,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /** The request a new copy's draft answers, as the studio shows it (story 11-09 review); null once its shop may no longer answer it. */
  private async requestOf(tx: Tx, row: DraftRow, content: DraftContent): Promise<DraftDto['request']> {
    if (!row.requestId || row.listingId !== null) return null;
    const title = typeof content.book.title === 'string' && content.book.title.trim() ? content.book.title : null;
    const author = typeof content.book.author === 'string' && content.book.author.trim() ? content.book.author : null;
    const condition = (content.copy.condition as DraftForRequest['condition'] | undefined) ?? null;
    const { isbn = null, publisher = null, publishedYear = null, pages = null } = content.book;
    const request = await this.published.describe(tx, row.requestId, row.storeId, {
      title,
      author,
      condition,
      isbn,
      publisher,
      publishedYear,
      pages,
      fromEditionId: content.fromEditionId,
    });
    return request && { id: request.id, title: request.title, acceptedCondition: request.acceptedCondition, readers: request.readers, mismatch: request.mismatch };
  }

  private async destroy(publicIds: string[]): Promise<void> {
    for (const publicId of publicIds) await destroyDiscarded(this.images, publicId, this.logger);
  }
}
