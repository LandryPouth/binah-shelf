import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import type { SessionUser } from '../identity/public/index.js';
import { PhoneVerifications } from '../phone-verification/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  type CreateShopApplicationDto,
  SHOP_TEXT_FORBIDDEN,
  type ShopApplicationDto,
} from './shop-application.dto.js';
import { freeSlug, slugify } from './slug.js';

const APPLICATION_COLUMNS = {
  id: true,
  slug: true,
  name: true,
  city: true,
  district: true,
  status: true,
  submittedAt: true,
  reviewedAt: true,
} as const satisfies Prisma.StoreSelect;

type ApplicationRow = Prisma.StoreGetPayload<{
  select: typeof APPLICATION_COLUMNS;
}>;

/** The slug only once approved: before, its suffix would reveal another shop's slug (see the DTO). */
const toDto = (row: ApplicationRow): ShopApplicationDto => ({
  ...row,
  slug: row.status === 'APPROVED' ? row.slug : null,
  submittedAt: row.submittedAt?.toISOString() ?? null,
  reviewedAt: row.reviewedAt?.toISOString() ?? null,
});

/** A slug taken between the read and the insert: tried again with the next free one. */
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

/**
 * A reader's own shop application (story 03-01): always the session's account, never an id
 * from the request. One shop per account (`Store.ownerId` unique).
 */
@Injectable()
export class ShopApplicationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly phones: PhoneVerifications,
  ) {}

  async find(user: SessionUser): Promise<ShopApplicationDto> {
    const row = await this.prisma.store.findUnique({
      where: { ownerId: user.id },
      select: APPLICATION_COLUMNS,
    });
    if (!row)
      throw new ApiError(
        HttpStatus.NOT_FOUND,
        'NO_APPLICATION',
        'Vous n’avez pas encore demandé de boutique.',
      );
    return toDto(row);
  }

  /**
   * Sends the application: PENDING, its slug from the name (`page-neuve`, then `page-neuve-2`
   * on a clash). 403 `EMAIL_NOT_CONFIRMED` before anything (the admin's answer goes to that
   * address), 409 `APPLICATION_EXISTS` for a second one, 400 `INVALID_SHOP_TEXT` for a
   * control or format character in the name or district, 400 `INVALID_SHOP_NAME` for a name
   * with no Latin letter or digit (its slug would be empty), 400 `INVALID_PHONE` for a number
   * that is not Cameroon's, 409 `PHONE_NOT_VERIFIED` unless this account verified that number by
   * WhatsApp code in the last 30 days (story 03-02), 409 `PHONE_IN_USE` when an approved shop of
   * another account already has it (one shop per number).
   */
  async create(
    user: SessionUser,
    input: CreateShopApplicationDto,
  ): Promise<ShopApplicationDto> {
    if (!user.emailVerified)
      throw new ApiError(
        HttpStatus.FORBIDDEN,
        'EMAIL_NOT_CONFIRMED',
        'Confirmez d’abord votre adresse email : la réponse de l’équipe vous sera envoyée.',
      );
    const hidden = (['name', 'district'] as const).filter((field) =>
      SHOP_TEXT_FORBIDDEN.test(input[field]),
    );
    if (hidden.length)
      throw new ApiError(
        HttpStatus.BAD_REQUEST,
        'INVALID_SHOP_TEXT',
        'Le nom et le quartier ne peuvent pas contenir de caractère invisible ou de contrôle : retapez-les.',
        hidden.map((field) => ({ field, rules: ['noControlOrFormat'] })),
      );
    const base = slugify(input.name);
    if (!base)
      throw new ApiError(
        HttpStatus.BAD_REQUEST,
        'INVALID_SHOP_NAME',
        'Le nom de la boutique doit contenir au moins une lettre latine (a à z, accents compris) ou un chiffre.',
        [{ field: 'name', rules: ['hasLatinLetterOrDigit'] }],
      );
    const phone = await this.verifiedPhone(user, input.phone);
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
            name: input.name,
            city: input.city,
            district: input.district,
            phone,
            status: 'PENDING',
            submittedAt: new Date(),
            owner: { connect: { id: user.id } },
          },
          select: APPLICATION_COLUMNS,
        });
        return toDto(row);
      } catch (error) {
        const target = uniqueTarget(error);
        // Two sends at once from the same account: the second meets the unique owner.
        if (target.includes('ownerId')) throw applicationExists();
        if (target.includes('slug') && attempt < SLUG_ATTEMPTS) continue;
        throw error;
      }
    }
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
      where: { phone, status: 'APPROVED', NOT: { ownerId: user.id } },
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

  /** `base`, or its first free `base-<n>`, among the slugs already stored (every status). */
  private async nextSlug(base: string): Promise<string> {
    const rows = await this.prisma.store.findMany({
      where: { OR: [{ slug: base }, { slug: { startsWith: `${base}-` } }] },
      select: { slug: true },
    });
    const pattern = new RegExp(`^${base}(-[0-9]+)?$`);
    return freeSlug(
      base,
      rows.map((r) => r.slug).filter((s) => pattern.test(s)),
    );
  }
}

function applicationExists(): ApiError {
  return new ApiError(
    HttpStatus.CONFLICT,
    'APPLICATION_EXISTS',
    'Vous avez déjà demandé une boutique : un compte en a une seule.',
  );
}
