import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import type { StoreStatus } from '../generated/prisma/enums.js';
import { localeOfAcceptLanguage, type SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { shopNotApproved } from './own-shop.js';
import { slugify } from './slug.js';
import { changedFields, pick, PROFILE_COLUMNS, type StoreChanges, type StoreProfile } from './store-change.rules.js';
import type { SellerStoreDto, StoreChangesDto } from './storefront.dto.js';

const noStore = () => new ApiError(HttpStatus.NOT_FOUND, 'NO_STORE', 'Vous n’avez pas encore de boutique en ligne.');
const noChange = () => new ApiError(HttpStatus.BAD_REQUEST, 'NO_CHANGE', 'Rien n’a changé : modifiez au moins un élément de votre vitrine.');
const invalidName = () =>
  new ApiError(
    HttpStatus.BAD_REQUEST,
    'INVALID_SHOP_NAME',
    'Le nom de la boutique doit contenir au moins une lettre latine (a à z, accents compris) ou un chiffre.',
    [{ field: 'changes.name', rules: ['hasLatinLetterOrDigit'] }],
  );

const SHOP_COLUMNS = { id: true, slug: true, status: true, ...PROFILE_COLUMNS } as const satisfies Prisma.StoreSelect;
type ShopRow = StoreProfile & { id: string; slug: string; status: StoreStatus };

/** The DTO's values as the shop holds them: an emptied `about` or `hours` is null. */
function asChanges(dto: StoreChangesDto): StoreChanges {
  const changes = Object.fromEntries(Object.entries(dto)) as StoreChanges;
  if (changes.about === '') changes.about = null;
  if (changes.hours === '') changes.hours = null;
  return changes;
}

function toDto({ id: _id, ...shop }: ShopRow): SellerStoreDto {
  return shop;
}

/**
 * « Ma vitrine » (story 03-07; story 04-11: changes go online at once, décidé par le propriétaire
 * le 05/12/2026). Always the shop owned by the session's user and approved, never an id from the
 * request. A change is written to `Store` with one journal line `SHOP_PROFILE_CHANGED` (the seller
 * as actor, before/after) in the same transaction; the slug never changes.
 */
@Injectable()
export class StorefrontService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** The seller's approved shop as it is live; 404 `NO_STORE` without one. */
  async mine(user: SessionUser): Promise<SellerStoreDto> {
    const shop = await this.prisma.store.findFirst({ where: { ownerId: user.id, status: 'APPROVED' }, select: SHOP_COLUMNS });
    if (!shop) throw noStore();
    return toDto(shop);
  }

  /**
   * Writes the fields of `changes` that differ from the live shop: 400 `NO_CHANGE` when none does,
   * 400 `INVALID_SHOP_NAME` for a name with no slug letter, 404 `NO_STORE` without an approved shop,
   * 403 `SHOP_NOT_APPROVED` when it is suspended (story 10-03).
   * The row is locked for the transaction, so the journal's « before » is what the write replaced
   * (two tabs at once: each its own line, the last write wins field by field). A change to the
   * tagline or « À propos » records the language they are written in (story 12-06).
   */
  async update(user: SessionUser, dto: StoreChangesDto, acceptLanguage?: string): Promise<SellerStoreDto> {
    if (dto.name !== undefined && !slugify(dto.name)) throw invalidName();
    const changes = asChanges(dto);
    return this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT s."id" FROM "Store" s WHERE s."ownerId" = ${user.id}::uuid AND s."status" = 'APPROVED' FOR UPDATE`);
      if (!locked) {
        // A suspended shop (story 10-03): refused as every seller write, not « no storefront yet ».
        const suspended = await tx.store.count({ where: { ownerId: user.id, status: 'SUSPENDED' } });
        throw suspended ? shopNotApproved() : noStore();
      }
      const live = await tx.store.findUniqueOrThrow({ where: { id: locked.id }, select: SHOP_COLUMNS });
      const after = changedFields(live, changes);
      if (Object.keys(after).length === 0) throw noChange();
      // The tagline and « À propos » are in their writer's language (story 12-06): the account's, else the page's.
      // Only a text written now moves it: clearing one keeps the other's language (review 1).
      const writesText = [after.tagline, after.about].some((text) => typeof text === 'string' && text.trim() !== '');
      const textLang = writesText ? { textLang: user.locale ?? localeOfAcceptLanguage(acceptLanguage) } : {};
      const updated = await tx.store.update({ where: { id: live.id }, data: { ...after, ...textLang }, select: SHOP_COLUMNS });
      await this.audit.record(tx, {
        actorId: user.id,
        action: 'SHOP_PROFILE_CHANGED',
        subjectType: 'Store',
        subjectId: live.id,
        before: pick(live, after) as Prisma.InputJsonObject,
        after: { ...after } as Prisma.InputJsonObject,
      });
      return toDto(updated);
    });
  }
}
