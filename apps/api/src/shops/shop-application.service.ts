import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService, SYSTEM_ACTOR_ID } from '../audit/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma, type StoreStatus } from '../generated/prisma/client.js';
import { localeOfAcceptLanguage, type SessionUser, type UserLocale } from '../identity/public/index.js';
import { PhoneVerifications } from '../phone-verification/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  type CreateShopApplicationDto,
  SHOP_TEXT_FIELDS,
  SHOP_TEXT_FORBIDDEN,
  type ShopApplicationDto,
  type SubmitShopApplicationDto,
  type UpdateShopApplicationDto,
} from './shop-application.dto.js';
import { freeSlug, slugify } from './slug.js';

/** The columns of an application as its owner sees it; the admin's detail adds to them (shop-review.service.ts). */
export const APPLICATION_COLUMNS = {
  id: true,
  slug: true,
  name: true,
  city: true,
  district: true,
  tagline: true,
  address: true,
  specialities: true,
  activityType: true,
  status: true,
  reviewNote: true,
  submittedAt: true,
  reviewedAt: true,
  updatedAt: true,
} as const satisfies Prisma.StoreSelect;

export type ApplicationRow = Prisma.StoreGetPayload<{
  select: typeof APPLICATION_COLUMNS;
}>;

/** The slug only once approved: before, its suffix would reveal another shop's slug (see the DTO). */
export const toApplicationDto = (row: ApplicationRow): ShopApplicationDto => ({
  ...row,
  slug: row.status === 'APPROVED' ? row.slug : null,
  submittedAt: row.submittedAt?.toISOString() ?? null,
  reviewedAt: row.reviewedAt?.toISOString() ?? null,
  updatedAt: row.updatedAt.toISOString(),
});

/** The reason of the platform's refusal when the owner deletes their account (story 03-04). */
const OWNER_DELETED = 'Compte supprimé';

/** The statuses in which the owner may still change the application (story 03-03). */
const EDITABLE: StoreStatus[] = ['DRAFT', 'CHANGES_REQUESTED'];

/** A slug taken between the read and the write: tried again with the next free one. */
const SLUG_ATTEMPTS = 3;

/** Which unique constraint a P2002 hit, as Prisma names its fields (driver adapter or not). */
function uniqueTarget(error: unknown): string {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  )
    return '';
  return JSON.stringify(error.meta ?? {});
}

/** A conditional update that matched no row (the status moved meanwhile). */
const isNotFound = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2025';

/** An empty tagline or address clears it (the database refuses an empty one). */
const orNull = (value: string | undefined) =>
  value === undefined ? undefined : value || null;

/**
 * A reader's own shop application (stories 03-01, 03-03): always the session's account, never
 * an id from the request. One shop per account (`Store.ownerId` unique). Its life: a DRAFT
 * saved at each step, sent PENDING, then reviewed (03-04); a change request reopens it.
 */
@Injectable()
export class ShopApplicationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly phones: PhoneVerifications,
    private readonly audit: AuditService,
  ) {}

  async find(user: SessionUser): Promise<ShopApplicationDto> {
    const row = await this.prisma.store.findUnique({
      where: { ownerId: user.id },
      select: APPLICATION_COLUMNS,
    });
    if (!row) throw noApplication();
    return toApplicationDto(row);
  }

  /**
   * Creates the DRAFT, its slug from the name (`page-neuve`, then `page-neuve-2` on a clash).
   * 409 `APPLICATION_EXISTS` for a second one, 400 `INVALID_SHOP_TEXT` for a control or format
   * character in a text, 400 `INVALID_SHOP_NAME` for a name with no Latin letter or digit (its
   * slug would be empty). Nothing of a draft is visible to anyone but its owner.
   */
  async create(
    user: SessionUser,
    input: CreateShopApplicationDto,
    acceptLanguage?: string,
  ): Promise<ShopApplicationDto> {
    checkTexts(input);
    const base = slugBase(input.name);
    if (
      await this.prisma.store.findUnique({
        where: { ownerId: user.id },
        select: { id: true },
      })
    )
      throw applicationExists();

    for (let attempt = 1; ; attempt++) {
      const slug = await this.nextSlug(base);
      try {
        const row = await this.prisma.store.create({
          data: {
            slug,
            ...profileData(input),
            ...taglineLanguage(user, input, null, acceptLanguage),
            name: input.name,
            city: input.city,
            district: input.district,
            status: 'DRAFT',
            // Never `owner: { connect }`: on a one-to-one, Prisma takes the owner off the shop he
            // already has instead of meeting the unique constraint.
            ownerId: user.id,
          },
          select: APPLICATION_COLUMNS,
        });
        return toApplicationDto(row);
      } catch (error) {
        const target = uniqueTarget(error);
        // Two creations at once from the same account: the second meets the unique owner.
        if (target.includes('ownerId')) throw applicationExists();
        if (target.includes('slug') && attempt < SLUG_ATTEMPTS) continue;
        throw error;
      }
    }
  }

  /**
   * Saves the fields sent, the others kept, while the application is DRAFT or
   * CHANGES_REQUESTED: 404 `NO_APPLICATION` before a draft, 409 `APPLICATION_LOCKED` once sent
   * (the update is conditional, so a send in between wins). A name with a new slug base moves
   * the slug with it, never after approval (nothing is editable then). Two tabs: the last write
   * wins.
   */
  async update(
    user: SessionUser,
    input: UpdateShopApplicationDto,
    acceptLanguage?: string,
  ): Promise<ShopApplicationDto> {
    checkTexts(input);
    const base = input.name === undefined ? null : slugBase(input.name);
    const current = await this.prisma.store.findUnique({
      where: { ownerId: user.id },
      select: { name: true, status: true, tagline: true },
    });
    if (!current) throw noApplication();
    if (!EDITABLE.includes(current.status)) throw applicationLocked();

    for (let attempt = 1; ; attempt++) {
      const slug =
        // The same base as the old name's keeps the slug (and its suffix); « Page 237 » renamed
        // « Page » gets « page » (review 1: a prefix of the old slug is a new base).
        base === null || base === slugify(current.name)
          ? undefined
          : await this.nextSlug(base, user.id);
      try {
        const row = await this.prisma.store.update({
          where: { ownerId: user.id, status: { in: EDITABLE } },
          data: { ...profileData(input), ...taglineLanguage(user, input, current.tagline, acceptLanguage), ...(slug && { slug }) },
          select: APPLICATION_COLUMNS,
        });
        return toApplicationDto(row);
      } catch (error) {
        if (isNotFound(error)) throw applicationLocked();
        if (uniqueTarget(error).includes('slug') && attempt < SLUG_ATTEMPTS)
          continue;
        throw error;
      }
    }
  }

  /**
   * Sends the application: PENDING, with its number. 403 `EMAIL_NOT_CONFIRMED` before anything
   * (the admin's answer goes to that address), 404 `NO_APPLICATION`, 409 `APPLICATION_LOCKED`
   * unless DRAFT or CHANGES_REQUESTED, 400 `APPLICATION_INCOMPLETE` naming each missing field
   * of the profile, 400 `INVALID_PHONE` for a number that is not Cameroon's, 409
   * `PHONE_NOT_VERIFIED` unless this account verified that number by WhatsApp code in the last
   * 30 days (story 03-02), 409 `PHONE_IN_USE` when an approved shop of another account has it.
   */
  async submit(
    user: SessionUser,
    input: SubmitShopApplicationDto,
  ): Promise<ShopApplicationDto> {
    if (!user.emailVerified)
      throw new ApiError(
        HttpStatus.FORBIDDEN,
        'EMAIL_NOT_CONFIRMED',
        'Confirmez d’abord votre adresse email : la réponse de l’équipe vous sera envoyée.',
      );
    const draft = await this.prisma.store.findUnique({
      where: { ownerId: user.id },
      select: APPLICATION_COLUMNS,
    });
    if (!draft) throw noApplication();
    if (!EDITABLE.includes(draft.status)) throw applicationLocked();
    checkComplete(draft);
    const phone = await this.verifiedPhone(user, input.phone);
    try {
      // Conditional on the profile still being whole: a save emptying a field between the
      // check above and here leaves the application a draft (review 1). A send forgets the
      // previous review's date and reviewer; its note stays, the admin's
      // « Note précédente » (story 03-04, décidé par l'humain le 02/12).
      const row = await this.prisma.store.update({
        where: { ownerId: user.id, status: { in: EDITABLE }, ...COMPLETE },
        data: {
          phone,
          status: 'PENDING',
          submittedAt: new Date(),
          reviewedAt: null,
          reviewedById: null,
        },
        select: APPLICATION_COLUMNS,
      });
      return toApplicationDto(row);
    } catch (error) {
      if (!isNotFound(error)) throw error;
      // Sent from another tab, or a field emptied, meanwhile: say which.
      const now = await this.prisma.store.findUnique({
        where: { ownerId: user.id },
        select: APPLICATION_COLUMNS,
      });
      if (!now || !EDITABLE.includes(now.status)) throw applicationLocked();
      checkComplete(now);
      throw applicationLocked();
    }
  }

  /**
   * « Modifier ma demande » after a refusal (story 03-04): REFUSED → DRAFT, the steps again, then
   * sent as any draft. The refusal's reason stays (`reviewNote`, shown as « Note précédente » to
   * the admin) and the history is the journal's: one line `SHOP_REOPENED` naming the owner, in the
   * same transaction. 404 `NO_APPLICATION`, 409 `NOT_REFUSED` in any other status (the update is
   * conditional, so two reopenings at once journal one line).
   */
  async reopen(user: SessionUser): Promise<ShopApplicationDto> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.store.updateMany({
        where: { ownerId: user.id, status: 'REFUSED' },
        data: { status: 'DRAFT' },
      });
      const row = await tx.store.findUnique({ where: { ownerId: user.id }, select: APPLICATION_COLUMNS });
      if (!row) throw noApplication();
      if (count === 0)
        throw new ApiError(
          HttpStatus.CONFLICT,
          'NOT_REFUSED',
          'Seule une demande refusée peut être reprise : rechargez la page.',
        );
      await this.audit.record(tx, {
        actorId: user.id,
        action: 'SHOP_REOPENED',
        subjectType: 'Store',
        subjectId: row.id,
        before: { status: 'REFUSED' },
        after: { status: 'DRAFT' },
      });
      return toApplicationDto(row);
    });
  }

  /**
   * Inside identity's account deletion (AccountDeletionHooks): an application not approved is
   * refused by the platform (reason « Compte supprimé », a journal line naming no admin, no email
   * since the address is gone) and its number and address are cleared; it leaves the queue.
   * An approved shop stays as it is: what it becomes is not story 03-04's (décidé par l'humain le
   * 02/12). The owner's other fields are their shop's public words, kept for the history. A
   * suspended shop stays suspended, as it is (story 10-03): the owner may still reinstate it.
   */
  async forgetOwner(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    // The name recorded at approval (story 08-05) goes with the account, whatever the shop's status.
    await tx.store.updateMany({ where: { ownerId: userId, ownerNameAtApproval: { not: null } }, data: { ownerNameAtApproval: null } });
    const shop = await tx.store.findUnique({ where: { ownerId: userId }, select: { id: true, status: true } });
    if (!shop || shop.status === 'APPROVED' || shop.status === 'SUSPENDED') return;
    const refusing = shop.status !== 'REFUSED';
    await tx.store.update({
      where: { id: shop.id },
      data: {
        phone: null,
        address: null,
        ...(refusing && { status: 'REFUSED', reviewNote: OWNER_DELETED, reviewedAt: new Date(), reviewedById: null }),
      },
    });
    if (refusing)
      await this.audit.record(tx, {
        actorId: SYSTEM_ACTOR_ID,
        action: 'SHOP_REFUSED',
        subjectType: 'Store',
        subjectId: shop.id,
        reason: OWNER_DELETED,
        before: { status: shop.status },
        after: { status: 'REFUSED' },
      });
  }

/** The typed number as E.164, once this account verified it and no other approved shop has it. */
  private async verifiedPhone(user: SessionUser, typed: string): Promise<string> {
    const phone = this.phones.normalize(typed);
    if (!phone)
      throw new ApiError(
        HttpStatus.BAD_REQUEST,
        'INVALID_PHONE',
        'Entrez un numéro camerounais : 9 chiffres commençant par 6 ou 2.',
        [{ field: 'phone', rules: ['cameroonPhone'] }],
      );
    if (!(await this.phones.isVerified(user.id, phone)))
      throw new ApiError(
        HttpStatus.CONFLICT,
        'PHONE_NOT_VERIFIED',
        'Vérifiez d’abord ce numéro avec le code reçu sur WhatsApp.',
      );
    const taken = await this.prisma.store.findFirst({
      // A suspended shop keeps its number (story 10-03): Store_phone_approved_key holds it too.
      where: { phone, status: { in: ['APPROVED', 'SUSPENDED'] }, NOT: { ownerId: user.id } },
      select: { id: true },
    });
    if (taken)
      throw new ApiError(
        HttpStatus.CONFLICT,
        'PHONE_IN_USE',
        'Ce numéro est déjà celui d’une autre boutique : utilisez-en un autre.',
      );
    return phone;
  }

  /**
   * `base`, or its first free `base-<n>`, among the slugs already stored (every status) but the
   * owner's own: « Page » (`page-2`) renamed « Page 2 » keeps `page-2` (review 2).
   */
  private async nextSlug(base: string, ownerId?: string): Promise<string> {
    const rows = await this.prisma.store.findMany({
      where: {
        OR: [{ slug: base }, { slug: { startsWith: `${base}-` } }],
        ...(ownerId && { NOT: { ownerId } }),
      },
      select: { slug: true },
    });
    const pattern = new RegExp(`^${base}(-[0-9]+)?$`);
    return freeSlug(
      base,
      rows.map((r) => r.slug).filter((s) => pattern.test(s)),
    );
  }
}

/** 400 `INVALID_SHOP_TEXT` naming each text with a control or format character. */
function checkTexts(input: UpdateShopApplicationDto): void {
  const hidden = SHOP_TEXT_FIELDS.filter((field) => {
    const value = input[field];
    return value !== undefined && SHOP_TEXT_FORBIDDEN.test(value);
  });
  if (hidden.length)
    throw new ApiError(
      HttpStatus.BAD_REQUEST,
      'INVALID_SHOP_TEXT',
      'Le texte de la boutique ne peut pas contenir de caractère invisible ou de contrôle : retapez-le.',
      hidden.map((field) => ({ field, rules: ['noControlOrFormat'] })),
    );
}

/** The slug of `name`; 400 `INVALID_SHOP_NAME` when it would be empty. */
function slugBase(name: string): string {
  const base = slugify(name);
  if (!base)
    throw new ApiError(
      HttpStatus.BAD_REQUEST,
      'INVALID_SHOP_NAME',
      'Le nom de la boutique doit contenir au moins une lettre latine (a à z, accents compris) ou un chiffre.',
      [{ field: 'name', rules: ['hasLatinLetterOrDigit'] }],
    );
  return base;
}

/** The database's side of `missingFields`: a row whose profile is whole (name, city, district are never null). */
const COMPLETE = {
  tagline: { not: null },
  address: { not: null },
  activityType: { not: null },
  NOT: { specialities: { isEmpty: true } },
} as const satisfies Prisma.StoreWhereInput;

/** 400 `APPLICATION_INCOMPLETE` naming each empty field of the profile. */
function checkComplete(row: Parameters<typeof missingFields>[0]): void {
  const missing = missingFields(row);
  if (missing.length)
    throw new ApiError(
      HttpStatus.BAD_REQUEST,
      'APPLICATION_INCOMPLETE',
      'La demande est incomplète : complétez la présentation de la boutique.',
      missing.map((field) => ({ field, rules: ['required'] })),
    );
}

/**
 * The language of a tagline written now (story 12-06): its writer's account's, else the page's.
 * Nothing when no tagline is sent, or the same one again (a form saves every field: the text
 * keeps the language it was written in).
 */
function taglineLanguage(
  user: SessionUser,
  input: UpdateShopApplicationDto,
  current: string | null,
  acceptLanguage: string | undefined,
): { textLang?: UserLocale } {
  const tagline = orNull(input.tagline);
  if (!tagline || tagline === current) return {};
  return { textLang: user.locale ?? localeOfAcceptLanguage(acceptLanguage) };
}

/** The profile columns among the fields sent; the others are left out (kept). */
function profileData(input: UpdateShopApplicationDto) {
  return {
    name: input.name,
    city: input.city,
    district: input.district,
    tagline: orNull(input.tagline),
    address: orNull(input.address),
    specialities: input.specialities,
    activityType: input.activityType,
  } satisfies Prisma.StoreUpdateInput;
}

/** The fields of the profile still empty, in the form's order (`SHOP_REQUIRED_FIELDS` of packages/shared). */
export function missingFields(
  row: Pick<
    ApplicationRow,
    | 'name'
    | 'tagline'
    | 'city'
    | 'district'
    | 'address'
    | 'specialities'
    | 'activityType'
  >,
): string[] {
  const filled = {
    name: Boolean(row.name),
    tagline: Boolean(row.tagline),
    city: Boolean(row.city),
    district: Boolean(row.district),
    address: Boolean(row.address),
    specialities: row.specialities.length > 0,
    activityType: Boolean(row.activityType),
  };
  return Object.entries(filled)
    .filter(([, ok]) => !ok)
    .map(([field]) => field);
}

function noApplication(): ApiError {
  return new ApiError(
    HttpStatus.NOT_FOUND,
    'NO_APPLICATION',
    'Vous n’avez pas encore demandé de boutique.',
  );
}

function applicationLocked(): ApiError {
  return new ApiError(
    HttpStatus.CONFLICT,
    'APPLICATION_LOCKED',
    'Votre demande est envoyée : elle ne peut plus être modifiée.',
  );
}

function applicationExists(): ApiError {
  return new ApiError(
    HttpStatus.CONFLICT,
    'APPLICATION_EXISTS',
    'Vous avez déjà demandé une boutique : un compte en a une seule.',
  );
}
