import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { MailDeliveryError, MailSender } from '../common/mail/mail-sender.js';
import { composeMail } from '../common/mail/templates.js';
import { Prisma } from '../generated/prisma/client.js';
import type { StoreStatus } from '../generated/prisma/enums.js';
import type { SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { slugify } from './slug.js';
import { storeChangeMail } from './store-change-mail.js';
import { changedFields, pick, unfitFields, PROFILE_COLUMNS, STORE_CHANGE_FIELDS, type StoreChangeField, type StoreChanges, type StoreProfile } from './store-change.rules.js';
import type {
  ProposedChangesDto,
  QueuedStoreChangeDto,
  SellerStoreDto,
  StoreChangeDetailDto,
  StoreChangeRequestDto,
  StoreChangesDto,
} from './store-change-requests.dto.js';

const noStore = () => new ApiError(HttpStatus.NOT_FOUND, 'NO_STORE', 'Vous n’avez pas encore de boutique en ligne.');
const noChange = () => new ApiError(HttpStatus.BAD_REQUEST, 'NO_CHANGE', 'Rien n’a changé : modifiez au moins un élément de votre vitrine.');
const changePending = () =>
  new ApiError(HttpStatus.CONFLICT, 'CHANGE_PENDING', 'Une modification attend déjà sa validation : annulez-la ou attendez la réponse de l’équipe.');
const noPending = () => new ApiError(HttpStatus.NOT_FOUND, 'NO_PENDING_CHANGE', 'Aucune modification n’attend de validation.');
const notFound = () => new ApiError(HttpStatus.NOT_FOUND, 'CHANGE_NOT_FOUND', 'Cette demande de modification est introuvable.');
const notPending = () => new ApiError(HttpStatus.CONFLICT, 'NOT_PENDING', 'Cette demande n’attend plus de validation.');
/** As for an application (03-04): an admin never decides on their own shop. */
const ownRequest = () => new ApiError(HttpStatus.FORBIDDEN, 'OWN_REQUEST', 'Votre propre boutique : un autre admin doit traiter cette demande.');
const invalidName = () =>
  new ApiError(
    HttpStatus.BAD_REQUEST,
    'INVALID_SHOP_NAME',
    'Le nom de la boutique doit contenir au moins une lettre latine (a à z, accents compris) ou un chiffre.',
    [{ field: 'changes.name', rules: ['hasLatinLetterOrDigit'] }],
  );

/** The guichet answers at most this many requests; a seller's history, this many. */
export const CHANGE_QUEUE_MAX = 200;
const HISTORY_MAX = 50;

const REQUEST_COLUMNS = {
  id: true,
  status: true,
  proposed: true,
  reason: true,
  createdAt: true,
  reviewedAt: true,
  reviewNote: true,
} as const satisfies Prisma.StoreChangeRequestSelect;
type RequestRow = Prisma.StoreChangeRequestGetPayload<{ select: typeof REQUEST_COLUMNS }>;

const STORE_COLUMNS = { id: true, slug: true, name: true, city: true, district: true } as const satisfies Prisma.StoreSelect;

const proposedOf = (row: { proposed: Prisma.JsonValue }) => row.proposed as StoreChanges;
const fieldsOf = (changes: StoreChanges) => STORE_CHANGE_FIELDS.filter((field) => field in changes) as StoreChangeField[];

/** A DTO's fields as a plain object (the mappers build object literals, never class instances). */
type Fields<T> = { [K in keyof T]: T[K] };

function toRequestDto(row: RequestRow): Fields<StoreChangeRequestDto> {
  return {
    id: row.id,
    status: row.status,
    proposed: proposedOf(row) as ProposedChangesDto,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    reviewNote: row.reviewNote,
  };
}

/** The DTO's values as the shop holds them: an emptied `about` or `hours` is null. */
function asChanges(dto: StoreChangesDto): StoreChanges {
  const changes = Object.fromEntries(Object.entries(dto)) as StoreChanges;
  if (changes.about === '') changes.about = null;
  if (changes.hours === '') changes.hours = null;
  return changes;
}

/** Two requests at once on one shop: the index StoreChangeRequest_one_pending_key refused the second. */
const isPendingClash = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/**
 * « Ma vitrine » (story 03-07): after approval, every change to what a reader reads is a request
 * the team validates (décision humaine du 01/12/2026); the live shop keeps its approved values
 * until then. The seller's side always works on the shop owned by the session's user, never an
 * id from the request; the admin's side is called only from `@Roles('ADMIN')` routes and refuses
 * an admin's own shop (403 `OWN_REQUEST`). Every decision is a conditional update on PENDING,
 * journaled in its transaction; the seller is emailed after the commit.
 */
@Injectable()
export class StoreChangeRequestsService {
  private readonly logger = new Logger(StoreChangeRequestsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mail: MailSender,
  ) {}

  // ——— The seller's side ———

  /** The seller's approved shop as it is live, and its latest request; 404 `NO_STORE` without one. */
  async mine(user: SessionUser): Promise<SellerStoreDto> {
    const shop = await this.ownShop(user);
    const latest = await this.prisma.storeChangeRequest.findFirst({
      where: { storeId: shop.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: REQUEST_COLUMNS,
    });
    const { id: _id, ...live } = shop;
    return { ...live, request: latest ? toRequestDto(latest) : null };
  }

  /**
   * Sends a request holding only the fields of `changes` that differ from the live shop: 400
   * `NO_CHANGE` when none does, 400 `INVALID_SHOP_NAME` for a name with no slug letter, 409
   * `CHANGE_PENDING` while another waits (the index settles two sends at once).
   */
  async request(user: SessionUser, changes: StoreChangesDto, reason: string): Promise<StoreChangeRequestDto> {
    if (changes.name !== undefined && !slugify(changes.name)) throw invalidName();
    const shop = await this.ownShop(user);
    const proposed = changedFields(shop, asChanges(changes));
    if (Object.keys(proposed).length === 0) throw noChange();
    if (await this.prisma.storeChangeRequest.count({ where: { storeId: shop.id, status: 'PENDING' } })) throw changePending();
    try {
      const row = await this.prisma.storeChangeRequest.create({
        data: { storeId: shop.id, proposed: proposed as Prisma.InputJsonObject, reason },
        select: REQUEST_COLUMNS,
      });
      return toRequestDto(row);
    } catch (error) {
      if (isPendingClash(error)) throw changePending();
      throw error;
    }
  }

  /** « Annuler la demande »: the pending request CANCELLED; 404 `NO_PENDING_CHANGE` when none waits. */
  async cancel(user: SessionUser): Promise<StoreChangeRequestDto> {
    const shop = await this.ownShop(user);
    const pending = await this.prisma.storeChangeRequest.findFirst({ where: { storeId: shop.id, status: 'PENDING' }, select: { id: true } });
    if (!pending) throw noPending();
    const { count } = await this.prisma.storeChangeRequest.updateMany({ where: { id: pending.id, status: 'PENDING' }, data: { status: 'CANCELLED' } });
    // Decided by an admin in between: nothing waits any more.
    if (count === 0) throw noPending();
    return toRequestDto(await this.prisma.storeChangeRequest.findUniqueOrThrow({ where: { id: pending.id }, select: REQUEST_COLUMNS }));
  }

  /** The seller's requests, newest first, with their statuses and the admin's notes. */
  async history(user: SessionUser): Promise<StoreChangeRequestDto[]> {
    const shop = await this.ownShop(user);
    const rows = await this.prisma.storeChangeRequest.findMany({
      where: { storeId: shop.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: HISTORY_MAX,
      select: REQUEST_COLUMNS,
    });
    return rows.map(toRequestDto);
  }

  /** A deleted account's pending request is cancelled with it (story 02-06's hook). */
  async forgetOwner(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.storeChangeRequest.updateMany({ where: { status: 'PENDING', store: { ownerId: userId } }, data: { status: 'CANCELLED' } });
  }

  // ——— The admin's side ———

  /** The pending requests, oldest first, beside the applications of the guichet. */
  async queue(admin: SessionUser): Promise<QueuedStoreChangeDto[]> {
    const rows = await this.prisma.storeChangeRequest.findMany({
      where: { status: 'PENDING' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: CHANGE_QUEUE_MAX,
      select: { id: true, proposed: true, createdAt: true, store: { select: { ...STORE_COLUMNS, ownerId: true } } },
    });
    return rows.map(({ store: { ownerId, ...store }, ...row }) => ({
      id: row.id,
      store,
      createdAt: row.createdAt.toISOString(),
      fields: fieldsOf(proposedOf(row)),
      ownedByYou: ownerId === admin.id,
    }));
  }

  /** The request with the live values read now (« ancien → nouveau »), its reason and the shop's other requests. */
  async detail(id: string, admin: SessionUser): Promise<StoreChangeDetailDto> {
    const row = await this.prisma.storeChangeRequest.findUnique({
      where: { id },
      select: {
        ...REQUEST_COLUMNS,
        store: { select: { ...STORE_COLUMNS, ...PROFILE_COLUMNS, ownerId: true, owner: { select: { name: true, deletedAt: true } } } },
      },
    });
    if (!row) throw notFound();
    const { store, ...request } = row;
    const others = await this.prisma.storeChangeRequest.findMany({
      where: { storeId: store.id, id: { not: id } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: HISTORY_MAX,
      select: REQUEST_COLUMNS,
    });
    const { id: storeId, slug, ownerId, owner, ...profile } = store;
    return {
      ...toRequestDto(request),
      store: { id: storeId, slug, name: profile.name, city: profile.city, district: profile.district },
      ownerName: owner && !owner.deletedAt ? owner.name : '',
      ownedByYou: ownerId === admin.id,
      current: profile,
      history: others.map(toRequestDto),
    };
  }

  /**
   * « Valider »: in one transaction, the request APPROVED (conditional on PENDING: of two
   * decisions, or a cancel, one wins and the other gets 409 `NOT_PENDING`), the proposed values
   * that still differ from the live ones written to the shop, and one journal line
   * `SHOP_PROFILE_CHANGED` with before/after, the seller's reason and the admin. The slug stays.
   */
  async approve(id: string, admin: SessionUser): Promise<StoreChangeRequestDto> {
    const { request, store, email } = await this.prisma.$transaction(async (tx) => {
      const found = await this.decidable(tx, id, admin);
      await this.markDecided(tx, id, { status: 'APPROVED', reviewedAt: new Date(), reviewedById: admin.id });
      const live = await tx.store.findUniqueOrThrow({ where: { id: found.storeId }, select: PROFILE_COLUMNS });
      const after = changedFields(live, proposedOf(found));
      const unfit = unfitFields(after);
      if (unfit.length)
        throw new ApiError(HttpStatus.CONFLICT, 'CHANGE_INVALID', 'Ces valeurs ne respectent plus les règles de la vitrine : refusez la demande en expliquant pourquoi.', unfit.map((field) => ({ field, rules: ['storefront'] })));
      if (Object.keys(after).length) await tx.store.update({ where: { id: found.storeId }, data: after });
      await this.audit.record(tx, {
        actorId: admin.id,
        action: 'SHOP_PROFILE_CHANGED',
        subjectType: 'Store',
        subjectId: found.storeId,
        reason: found.reason,
        before: pick(live, after) as Prisma.InputJsonObject,
        after: { ...after } as Prisma.InputJsonObject,
      });
      return {
        request: await tx.storeChangeRequest.findUniqueOrThrow({ where: { id }, select: REQUEST_COLUMNS }),
        store: { name: after.name ?? live.name },
        email: found.email,
      };
    });
    this.tell(email, 'APPROVED', store.name, null, id);
    return toRequestDto(request);
  }

  /** « Refuser »: REFUSED with its reason (10–500 characters, checked by the DTO), journaled; the live shop untouched. */
  async refuse(id: string, admin: SessionUser, reason: string): Promise<StoreChangeRequestDto> {
    const { request, name, email } = await this.prisma.$transaction(async (tx) => {
      const found = await this.decidable(tx, id, admin);
      await this.markDecided(tx, id, { status: 'REFUSED', reviewedAt: new Date(), reviewedById: admin.id, reviewNote: reason });
      await this.audit.record(tx, {
        actorId: admin.id,
        action: 'SHOP_PROFILE_CHANGE_REFUSED',
        subjectType: 'Store',
        subjectId: found.storeId,
        reason,
        after: { requestId: id, fields: fieldsOf(proposedOf(found)) },
      });
      return {
        request: await tx.storeChangeRequest.findUniqueOrThrow({ where: { id }, select: REQUEST_COLUMNS }),
        name: found.storeName,
        email: found.email,
      };
    });
    this.tell(email, 'REFUSED', name, reason, id);
    return toRequestDto(request);
  }

  /** The seller's shop, found by the session's user: only an approved one is a storefront. */
  private async ownShop(user: SessionUser): Promise<StoreProfile & { id: string; slug: string; status: StoreStatus }> {
    const shop = await this.prisma.store.findFirst({
      where: { ownerId: user.id, status: 'APPROVED' },
      select: { id: true, slug: true, status: true, ...PROFILE_COLUMNS },
    });
    if (!shop) throw noStore();
    return shop;
  }

  /** 404 unknown, 403 the admin's own shop, 409 no longer pending. */
  private async decidable(tx: Prisma.TransactionClient, id: string, admin: SessionUser) {
    const row = await tx.storeChangeRequest.findUnique({
      where: { id },
      select: { status: true, proposed: true, reason: true, storeId: true, store: { select: { name: true, ownerId: true, owner: { select: { email: true, deletedAt: true } } } } },
    });
    if (!row) throw notFound();
    if (row.store.ownerId === admin.id) throw ownRequest();
    if (row.status !== 'PENDING') throw notPending();
    const owner = row.store.owner;
    return {
      storeId: row.storeId,
      storeName: row.store.name,
      proposed: row.proposed,
      reason: row.reason,
      email: owner && !owner.deletedAt ? owner.email : null,
    };
  }

  private async markDecided(tx: Prisma.TransactionClient, id: string, data: Prisma.StoreChangeRequestUncheckedUpdateManyInput): Promise<void> {
    const { count } = await tx.storeChangeRequest.updateMany({ where: { id, status: 'PENDING' }, data });
    if (count === 0) throw notPending();
  }

  /** Emails the seller after the commit, without holding the admin's answer; tried twice, then logged (never the address). */
  private tell(email: string | null, decision: 'APPROVED' | 'REFUSED', shopName: string, reason: string | null, requestId: string): void {
    if (!email) return;
    this.send(email, decision, shopName, reason, requestId).catch(() =>
      this.logger.error('Store change email not delivered', { decision, requestId, errorCode: 'MAIL_UNEXPECTED' }),
    );
  }

  private async send(email: string, decision: 'APPROVED' | 'REFUSED', shopName: string, reason: string | null, requestId: string): Promise<void> {
    const message = composeMail(email, storeChangeMail(decision, shopName, reason));
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await this.mail.send(message);
        return;
      } catch (error) {
        if (attempt < 2) continue;
        this.logger.error('Store change email not delivered', {
          decision,
          requestId,
          errorCode: error instanceof MailDeliveryError ? error.code : 'MAIL_UNEXPECTED',
        });
      }
    }
  }
}
