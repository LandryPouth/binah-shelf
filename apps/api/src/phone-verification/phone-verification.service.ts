import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { PhoneCodeSender, type PhoneDeliveryCode, PhoneDeliveryError } from '../common/phone-messages/phone-code-sender.js';
import { maskPhone } from '../common/phone-messages/phone-mask.js';
import type { SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  CODE_TTL_MS,
  HOUR_MS,
  MAX_ATTEMPTS,
  RESEND_AFTER_MS,
  VERIFIED_FOR_MS,
  codeState,
  codesMatch,
  generateCode,
  hashCode,
  issueDecision,
  phoneCodePepper,
} from './code-rules.js';
import type { PhoneCodeSentDto, PhoneVerifiedDto } from './phone-verification.dto.js';
import { normalizeCameroonPhone } from './phone-number.js';

/** One callback request per account a day: the team calls back « sous 24 h ». */
const CALLBACK_WINDOW_MS = 24 * HOUR_MS;
export const PHONE_CALLBACK_REQUESTED = 'PHONE_CALLBACK_REQUESTED';

/**
 * Failures that are the reader's number, not the provider: the code counts against the hourly
 * limit (it may have cost a message). A provider down or refusing our own configuration does not.
 */
const NUMBER_FAILURES: readonly PhoneDeliveryCode[] = ['NOT_ON_WHATSAPP', 'INVALID_NUMBER'];

const dead = () =>
  new ApiError(HttpStatus.GONE, 'CODE_DEAD', 'Ce code ne marche plus : demandez-en un nouveau.');

/**
 * The account's phone verification (story 03-02): always the session's account. A code is
 * 6 digits, stored as a peppered hash bound to the account and the number, valid 10 minutes,
 * 3 tries, 3 codes an hour, « Renvoyer » after 60 s; only the account's latest code counts.
 */
@Injectable()
export class PhoneVerificationService {
  private readonly logger = new Logger(PhoneVerificationService.name);
  /** Read once: production without PHONE_CODE_PEPPER refuses to start. */
  private readonly pepper = phoneCodePepper();

  constructor(
    private readonly prisma: PrismaService,
    private readonly sender: PhoneCodeSender,
    private readonly audit: AuditService,
  ) {}

  /** Sends a new code to `typed` (normalised); the account's earlier codes die once it is sent. */
  async issue(user: SessionUser, typed: string, now = new Date()): Promise<PhoneCodeSentDto> {
    const phoneE164 = this.normalise(typed);
    const code = generateCode();
    const codeHash = hashCode(code, { pepper: this.pepper, userId: user.id, phoneE164 });

    const created = await this.prisma.$transaction(async (tx) => {
      // One issue at a time per account: two tabs cannot both pass the limits.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`phone-verification:${user.id}`}))`;
      const recent = await tx.phoneVerification.findMany({
        where: { userId: user.id, createdAt: { gt: new Date(now.getTime() - HOUR_MS) } },
        select: { createdAt: true, phoneE164: true },
      });
      const decision = issueDecision(recent, phoneE164, now);
      if (!decision.ok) {
        const retryAfter = Math.ceil(decision.retryAfterMs / 1000);
        throw decision.reason === 'hourly'
          ? new ApiError(
              HttpStatus.TOO_MANY_REQUESTS,
              'TOO_MANY_CODES',
              '3 codes par heure au maximum, pour protéger votre compte.',
              { retryAfter },
            )
          : new ApiError(
              HttpStatus.TOO_MANY_REQUESTS,
              'RESEND_TOO_SOON',
              'Attendez un instant avant de redemander un code.',
              { retryAfter },
            );
      }
      return tx.phoneVerification.create({
        data: {
          userId: user.id,
          phoneE164,
          codeHash,
          createdAt: now,
          expiresAt: new Date(now.getTime() + CODE_TTL_MS),
        },
        select: { id: true },
      });
    });

    let providerMessageId: string | null;
    try {
      ({ providerMessageId } = await this.sender.sendCode(phoneE164, code, 'fr'));
    } catch (error) {
      throw await this.undeliverable(created.id, error, now);
    }

    await this.prisma.$transaction([
      this.prisma.phoneVerification.update({ where: { id: created.id }, data: { providerMessageId } }),
      // « Le nouveau code remplace l'ancien » (two tabs: the older one answers 410).
      this.prisma.phoneVerification.updateMany({
        where: { userId: user.id, id: { not: created.id }, consumedAt: null, expiresAt: { gt: now } },
        data: { expiresAt: now },
      }),
    ]);
    return {
      phoneMasked: maskPhone(phoneE164),
      expiresAt: new Date(now.getTime() + CODE_TTL_MS).toISOString(),
      resendAfter: new Date(now.getTime() + RESEND_AFTER_MS).toISOString(),
    };
  }

  /**
   * Checks `code` against the account's latest code. Each try is counted first, by a
   * conditional update, so no race gets more than 3 comparisons. Right → verified and spent;
   * wrong → 422 with the tries left; dead (expired, spent, 3 tries, replaced) → 410.
   */
  async check(user: SessionUser, code: string, now = new Date()): Promise<PhoneVerifiedDto> {
    const row = await this.prisma.phoneVerification.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      select: { id: true, phoneE164: true, codeHash: true, expiresAt: true, attempts: true, consumedAt: true },
    });
    if (!row || codeState(row, now) === 'dead') throw dead();
    const right = codesMatch(code, row.codeHash, { pepper: this.pepper, userId: user.id, phoneE164: row.phoneE164 });
    // A code a newer one replaced (another tab): « ne marche plus », not « ne correspond pas ».
    if (!right && (await this.isReplacedCode(user.id, row.id, code, now))) throw dead();

    const counted = await this.prisma.phoneVerification.updateMany({
      where: { id: row.id, consumedAt: null, attempts: { lt: MAX_ATTEMPTS }, expiresAt: { gt: now } },
      data: { attempts: { increment: 1 } },
    });
    if (counted.count !== 1) throw dead();

    // The answer only after the try is counted: no race gets more than 3 answers.
    if (!right) {
      const { attempts } = await this.prisma.phoneVerification.findUniqueOrThrow({
        where: { id: row.id },
        select: { attempts: true },
      });
      const attemptsLeft = Math.max(0, MAX_ATTEMPTS - attempts);
      throw new ApiError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'CODE_INVALID',
        attemptsLeft > 0
          ? `Ce code ne correspond pas. Encore ${attemptsLeft} essai${attemptsLeft > 1 ? 's' : ''}.`
          : 'Ce code ne correspond pas. Plus d’essai : demandez un nouveau code.',
        { attemptsLeft },
      );
    }

    const spent = await this.prisma.phoneVerification.updateMany({
      where: { id: row.id, consumedAt: null },
      data: { consumedAt: now, verifiedAt: now },
    });
    if (spent.count !== 1) throw dead();
    return { phoneMasked: maskPhone(row.phoneE164), verifiedAt: now.toISOString() };
  }

  /**
   * « Être rappelé par l'équipe »: a journal line the admin sees in the guichet (story 03-04).
   * Once a day per account; a second request the same day changes nothing.
   */
  async requestCallback(user: SessionUser, typed: string, now = new Date()): Promise<void> {
    const phoneE164 = this.normalise(typed);
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`phone-callback:${user.id}`}))`;
      const already = await tx.auditEntry.count({
        where: {
          action: PHONE_CALLBACK_REQUESTED,
          subjectType: 'User',
          subjectId: user.id,
          createdAt: { gt: new Date(now.getTime() - CALLBACK_WINDOW_MS) },
        },
      });
      if (already) return;
      await this.audit.record(tx, {
        actorId: user.id,
        action: PHONE_CALLBACK_REQUESTED,
        subjectType: 'User',
        subjectId: user.id,
        after: { phone: phoneE164 },
      });
    });
  }

  /** Whether `userId` verified `phoneE164` within the last 30 days. */
  async isVerified(userId: string, phoneE164: string, now = new Date()): Promise<boolean> {
    const found = await this.prisma.phoneVerification.count({
      where: { userId, phoneE164, verifiedAt: { gt: new Date(now.getTime() - VERIFIED_FOR_MS) } },
    });
    return found > 0;
  }

  /**
   * Whether `code` is one of the account's earlier codes of the last hour (at most a few, the
   * hourly limit bounds them), never spent. Typing one costs no try of the live code.
   */
  private async isReplacedCode(userId: string, liveId: string, code: string, now: Date): Promise<boolean> {
    const earlier = await this.prisma.phoneVerification.findMany({
      where: { userId, id: { not: liveId }, consumedAt: null, createdAt: { gt: new Date(now.getTime() - HOUR_MS) } },
      select: { phoneE164: true, codeHash: true },
    });
    return earlier.some((r) => codesMatch(code, r.codeHash, { pepper: this.pepper, userId, phoneE164: r.phoneE164 }));
  }

  private normalise(typed: string): string {
    const phoneE164 = normalizeCameroonPhone(typed);
    if (!phoneE164)
      throw new ApiError(
        HttpStatus.BAD_REQUEST,
        'INVALID_PHONE',
        'Entrez un numéro camerounais : 9 chiffres commençant par 6 ou 2.',
        [{ field: 'phone', rules: ['cameroonPhone'] }],
      );
    return phoneE164;
  }

  /**
   * The provider did not take the code: logged with its constant only, the row forgotten (the
   * provider's fault, not counted) or killed (the number's fault, counted), and the answer.
   */
  private async undeliverable(id: string, error: unknown, now: Date): Promise<ApiError> {
    const code: PhoneDeliveryCode = error instanceof PhoneDeliveryError ? error.code : 'PROVIDER_UNAVAILABLE';
    this.logger.error('Phone code not delivered', {
      errorCode: code,
      ...(error instanceof PhoneDeliveryError && error.providerCode !== undefined && { code: `META_${error.providerCode}` }),
    });
    if (NUMBER_FAILURES.includes(code))
      await this.prisma.phoneVerification.update({ where: { id }, data: { expiresAt: now } });
    else await this.prisma.phoneVerification.delete({ where: { id } });

    if (code === 'NOT_ON_WHATSAPP')
      return new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'PHONE_NOT_ON_WHATSAPP', 'Ce numéro n’a pas WhatsApp.');
    if (code === 'INVALID_NUMBER')
      return new ApiError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'PHONE_REFUSED',
        'WhatsApp refuse ce numéro : vérifiez-le ou utilisez-en un autre.',
      );
    return new ApiError(
      HttpStatus.SERVICE_UNAVAILABLE,
      'PHONE_PROVIDER_UNAVAILABLE',
      'WhatsApp ne répond pas. Réessayez dans un instant.',
    );
  }
}
