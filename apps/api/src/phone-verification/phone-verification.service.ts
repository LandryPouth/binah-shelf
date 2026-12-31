import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AuditService, SYSTEM_ACTOR_ID } from '../audit/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { PhoneCodeSender, type PhoneDeliveryCode, PhoneDeliveryError } from '../common/phone-messages/phone-code-sender.js';
import { maskPhone } from '../common/phone-messages/phone-mask.js';
import type { SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import {
  CODE_TTL_MS,
  HOUR_MS,
  MAX_ATTEMPTS,
  RESEND_AFTER_MS,
  UNCOUNTED_FAILURES,
  VERIFIED_FOR_MS,
  codeState,
  codesMatch,
  generateCode,
  hashCode,
  type IssueDecision,
  issueDecision,
  numberDecision,
  phoneCodePepper,
} from './code-rules.js';
import { type DeliveryFailure, FREED_BY_DELIVERY_FAILURE } from '../common/phone-messages/whatsapp-errors.js';
import type { PhoneDeliveryStatus } from './whatsapp-webhook/delivery-rules.js';
import { MetaWebhookPending } from '../meta-webhook/public/index.js';
import type { CurrentPhoneCodeDto, MyPhoneDto, PhoneCallbackRequestedDto, PhoneCodeSentDto, PhoneVerifiedDto } from './phone-verification.dto.js';
import { normalizeCameroonPhone } from '../common/phone/cameroon-phone.js';
import { lockCallbacks, openRequests, PHONE_CALLBACK_DONE, PHONE_CALLBACK_REQUESTED } from './callback-journal.js';
import { lockNumberFacts, PhoneVerifiedHooks } from './phone-verified-hooks.js';

/** The window of the send a callback answers: the team calls back « sous 24 h ». */
const CALLBACK_WINDOW_MS = 24 * HOUR_MS;
/** An account has at most one open callback request: a bound for the reads, not a page. */
const OPEN_PER_ACCOUNT_MAX = 10;

/** The sends a callback answers: WhatsApp could not carry the code to that number. */
const CALLBACK_FAILURES: readonly PhoneDeliveryCode[] = ['NOT_ON_WHATSAPP', 'PROVIDER_UNAVAILABLE', 'PROVIDER_TIMEOUT'];

/** The rows the limits count: sent, being sent, or failed in a way that may have cost a message (03-02). */
const COUNTED: Prisma.PhoneVerificationWhereInput = {
  OR: [{ failure: null }, { failure: { notIn: [...UNCOUNTED_FAILURES] } }],
};

/**
 * The account's hourly limit and the 60 s wait also skip a code WhatsApp reported undelivered
 * for another reason than « pas de WhatsApp » (webhook `failed`, story 03-06; décidé par
 * l’humain le 02/12): « Renvoyer » after it is free. « Pas de WhatsApp » stays counted, like
 * 03-02's synchronous refusal; the per-number cap counts every code (`COUNTED`).
 */
const COUNTED_FOR_ACCOUNT: Prisma.PhoneVerificationWhereInput = {
  AND: [COUNTED, { OR: [{ deliveryError: null }, { deliveryError: { notIn: [...FREED_BY_DELIVERY_FAILURE] } }] }],
};

const emailFirst = () =>
  new ApiError(
    HttpStatus.FORBIDDEN,
    'EMAIL_NOT_CONFIRMED',
    'Confirmez d’abord votre adresse email : le code part ensuite sur WhatsApp.',
  );

/** 429 for a refused issue, with the seconds to wait. */
function tooMany(decision: Exclude<IssueDecision, { ok: true }>): ApiError {
  const details = { retryAfter: Math.ceil(decision.retryAfterMs / 1000) };
  if (decision.reason === 'hourly')
    return new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'TOO_MANY_CODES', '3 codes par heure au maximum, pour protéger votre compte.', details);
  if (decision.reason === 'number')
    return new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'NUMBER_TOO_MANY_CODES', 'Ce numéro a reçu trop de codes : réessayez plus tard.', details);
  return new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'RESEND_TOO_SOON', 'Attendez un instant avant de redemander un code.', details);
}

const dead = () =>
  new ApiError(HttpStatus.GONE, 'CODE_DEAD', 'Ce code ne marche plus : demandez-en un nouveau.');

/**
 * The account's phone verification (story 03-02): always the session's account. A code is
 * 6 digits, stored as a peppered hash bound to the account and the number, valid 10 minutes,
 * 3 tries, 3 codes an hour per account and 5 per number, « Renvoyer » after 60 s; only the
 * account's latest sent code counts.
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
    private readonly webhook: MetaWebhookPending,
    private readonly verifiedHooks: PhoneVerifiedHooks,
  ) {}

  /**
   * Sends a new code to `typed` (normalised). The account's earlier codes die once it is sent,
   * never before: until then the live code keeps working. 403 while the email is unconfirmed.
   */
  async issue(user: SessionUser, typed: string, clock?: Date): Promise<PhoneCodeSentDto> {
    if (!user.emailVerified) throw emailFirst();
    return this.send(user, this.normalise(typed), null, clock);
  }

  /**
   * One code to `phoneE164`, proving what `context` names (null: the account's own phone). Every
   * context shares the account's and the number's limits; a new code replaces its context's only.
   */
  async send(user: SessionUser, phoneE164: string, context: string | null, clock?: Date): Promise<PhoneCodeSentDto> {
    if (!user.emailVerified) throw emailFirst();
    const code = generateCode();
    const codeHash = hashCode(code, { pepper: this.pepper, userId: user.id, phoneE164 });

    const created = await this.prisma.$transaction(async (tx) => {
      // One issue at a time per account, then per number (always in this order: no deadlock),
      // so neither two tabs nor two accounts pass a limit together.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`phone-verification:${user.id}`}))`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`phone-verification-number:${phoneE164}`}))`;
      // Read after the locks: the account's codes are created in lock order, so « older » is « created before ».
      const now = clock ?? new Date();
      const hourAgo = new Date(now.getTime() - HOUR_MS);
      const recent = await tx.phoneVerification.findMany({
        where: { userId: user.id, createdAt: { gt: hourAgo }, ...COUNTED_FOR_ACCOUNT },
        select: { createdAt: true, phoneE164: true },
      });
      const mine = issueDecision(recent, phoneE164, now);
      if (!mine.ok) throw tooMany(mine);
      const toNumber = await tx.phoneVerification.findMany({
        where: { phoneE164, createdAt: { gt: hourAgo }, ...COUNTED },
        select: { createdAt: true },
      });
      const shared = numberDecision(toNumber, now);
      if (!shared.ok) throw tooMany(shared);
      return tx.phoneVerification.create({
        data: { userId: user.id, phoneE164, context, codeHash, createdAt: now, expiresAt: new Date(now.getTime() + CODE_TTL_MS) },
        select: { id: true, createdAt: true },
      });
    });

    let providerMessageId: string | null;
    try {
      ({ providerMessageId } = await this.sender.sendCode(phoneE164, code, 'fr'));
    } catch (error) {
      throw await this.undeliverable(created.id, error);
    }

    const sentAt = clock ?? new Date();
    await this.prisma.$transaction([
      this.prisma.phoneVerification.update({
        where: { id: created.id },
        data: { providerMessageId, sentAt, deliveryStatus: 'SENT', deliveryUpdatedAt: sentAt },
      }),
      // « Le nouveau code remplace l'ancien »: only codes created before this one, whichever
      // send finishes last (two tabs: the older answers 410).
      this.prisma.phoneVerification.updateMany({
        where: { userId: user.id, context, createdAt: { lt: created.createdAt }, consumedAt: null, expiresAt: { gt: sentAt } },
        data: { expiresAt: sentAt },
      }),
    ]);
    // Statuses Meta sent before the message id was stored (03-06): applied now, same rules.
    if (providerMessageId) await this.webhook.applyPending(providerMessageId);
    return {
      id: created.id,
      phoneMasked: maskPhone(phoneE164),
      expiresAt: new Date(created.createdAt.getTime() + CODE_TTL_MS).toISOString(),
      resendAfter: new Date(created.createdAt.getTime() + RESEND_AFTER_MS).toISOString(),
    };
  }

  /**
   * Checks `code` against the account's latest sent code (one still being sent, or whose send
   * failed, hides nothing). Each try is counted first, by a
   * conditional update, so no race gets more than 3 comparisons. Right → verified and spent;
   * wrong → 422 with the tries left; dead (expired, spent, 3 tries, replaced) → 410.
   */
  async check(user: SessionUser, code: string, now = new Date()): Promise<PhoneVerifiedDto> {
    const row = await this.matching(user.id, null, code, now);
    await this.prisma.$transaction(async (tx) => {
      // Before the row turns verified: a yes being written for this account or number waits, then sees it (11-03 round 2).
      await lockNumberFacts(tx, user.id, row.phoneE164);
      const spent = await tx.phoneVerification.updateMany({
        where: { id: row.id, consumedAt: null },
        data: { consumedAt: now, verifiedAt: now },
      });
      if (spent.count !== 1) throw dead();
      await this.closeCallbacks(tx, user.id);
      // Other modules' facts about numbers (a reader's yes, story 11-03) change now, not on a later read.
      await this.verifiedHooks.run(tx, user.id, row.phoneE164);
    });
    return { phoneMasked: maskPhone(row.phoneE164), verifiedAt: now.toISOString() };
  }

  /**
   * The code asked for `context` on `phoneE164`: the same three tries, spent once, in one
   * transaction with `within` (what it proves is written with it, or the code is not spent). Never a
   * verification of the account's phone (`verifiedAt` stays empty).
   */
  async checkFor(
    user: SessionUser,
    context: string,
    phoneE164: string,
    code: string,
    within: (tx: Prisma.TransactionClient) => Promise<void>,
    first?: (tx: Prisma.TransactionClient) => Promise<void>,
    now = new Date(),
  ): Promise<void> {
    const row = await this.matching(user.id, context, code, now, phoneE164);
    await this.prisma.$transaction(async (tx) => {
      await first?.(tx);
      const spent = await tx.phoneVerification.updateMany({ where: { id: row.id, consumedAt: null }, data: { consumedAt: now } });
      if (spent.count !== 1) throw dead();
      await within(tx);
    });
  }

  /** The live code of `context` that `code` matches, its try counted; 410 or 422 otherwise. */
  private async matching(userId: string, context: string | null, code: string, now: Date, to?: string): Promise<{ id: string; phoneE164: string }> {
    const row = await this.prisma.phoneVerification.findFirst({
      where: { userId, context, ...(to && { phoneE164: to }), sentAt: { not: null } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, phoneE164: true, codeHash: true, expiresAt: true, attempts: true, consumedAt: true },
    });
    if (!row || codeState(row, now) === 'dead') throw dead();
    const right = codesMatch(code, row.codeHash, { pepper: this.pepper, userId, phoneE164: row.phoneE164 });
    // A code a newer one replaced (another tab): « ne marche plus », not « ne correspond pas ».
    if (!right && (await this.isReplacedCode(userId, context, row.id, code, now))) throw dead();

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
    return row;
  }

  /**
   * « Être rappelé par l'équipe »: a journal line the admin sees in the guichet (story 03-04).
   * Only for a number this account's latest send to failed for lack of WhatsApp (or WhatsApp
   * down) in the last 24 h, else 409 `CALLBACK_NOT_NEEDED`; 403 while the email is unconfirmed.
   * One open request per account: the same number again changes nothing; another number
   * replaces it with a new line naming it (the journal is append-only), and says so. Once the
   * request is closed (« Fait », or a number verified), a new one is a new line, even the same
   * day (décidé par l'humain le 02/12).
   */
  async requestCallback(user: SessionUser, typed: string, now = new Date()): Promise<PhoneCallbackRequestedDto> {
    if (!user.emailVerified) throw emailFirst();
    const phoneE164 = this.normalise(typed);
    const dayAgo = new Date(now.getTime() - CALLBACK_WINDOW_MS);
    const lastSend = await this.prisma.phoneVerification.findFirst({
      where: { userId: user.id, context: null, phoneE164, createdAt: { gt: dayAgo } },
      orderBy: { createdAt: 'desc' },
      select: { failure: true, deliveryStatus: true },
    });
    // Refused at the send (03-02), or reported undelivered by the webhook afterwards (03-06).
    const failed =
      CALLBACK_FAILURES.includes((lastSend?.failure ?? '') as PhoneDeliveryCode) || lastSend?.deliveryStatus === 'FAILED';
    if (!failed)
      throw new ApiError(
        HttpStatus.CONFLICT,
        'CALLBACK_NOT_NEEDED',
        'Le rappel sert quand WhatsApp n’a pas pu remettre le code à ce numéro.',
      );
    return this.prisma.$transaction(async (tx) => {
      await lockCallbacks(tx, user.id);
      const open = (await openRequests(tx, user.id, OPEN_PER_ACCOUNT_MAX)).at(-1);
      if (open?.phone === phoneE164) return { phoneMasked: maskPhone(phoneE164), replaced: false };
      await this.audit.record(tx, {
        actorId: user.id,
        action: PHONE_CALLBACK_REQUESTED,
        subjectType: 'User',
        subjectId: user.id,
        ...(open && { before: { phone: open.phone, requestId: open.id } }),
        after: { phone: phoneE164 },
      });
      return { phoneMasked: maskPhone(phoneE164), replaced: Boolean(open) };
    });
  }

  /**
   * A number verified: the account's open callback is closed by the platform (« Fait », actor
   * `SYSTEM_ACTOR_ID`), in the verification's transaction (décidé par l'humain le 02/12).
   */
  private async closeCallbacks(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await lockCallbacks(tx, userId);
    for (const request of await openRequests(tx, userId, OPEN_PER_ACCOUNT_MAX))
      await this.audit.record(tx, {
        actorId: SYSTEM_ACTOR_ID,
        action: PHONE_CALLBACK_DONE,
        subjectType: 'User',
        subjectId: userId,
        reason: 'Numéro vérifié par WhatsApp',
        after: { requestId: request.id },
      });
  }

  /**
   * A sent code of the session's account, with what WhatsApp said of it: the one `id` names
   * (the send the code step polls for a minute), or the latest. 404 when there is none (an id of
   * another account included). A code undelivered for another reason than « pas de WhatsApp »
   * may be sent again at once: its `resendAfter` says so.
   */
  async current(userId: string, id?: string): Promise<CurrentPhoneCodeDto> {
    const row = await this.prisma.phoneVerification.findFirst({
      where: { userId, context: null, ...(id && { id }), sentAt: { not: null } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        phoneE164: true,
        createdAt: true,
        expiresAt: true,
        deliveryStatus: true,
        deliveryError: true,
        deliveryUpdatedAt: true,
      },
    });
    if (!row) throw new ApiError(HttpStatus.NOT_FOUND, 'NO_CURRENT_CODE', 'Aucun code envoyé.');
    const deliveryError = row.deliveryStatus === 'FAILED' ? ((row.deliveryError ?? 'OTHER') as DeliveryFailure) : null;
    let resendAfter = new Date(row.createdAt.getTime() + RESEND_AFTER_MS);
    if (deliveryError && FREED_BY_DELIVERY_FAILURE.includes(deliveryError) && row.deliveryUpdatedAt && row.deliveryUpdatedAt < resendAfter)
      resendAfter = row.deliveryUpdatedAt;
    return {
      id: row.id,
      phoneMasked: maskPhone(row.phoneE164),
      expiresAt: row.expiresAt.toISOString(),
      resendAfter: resendAfter.toISOString(),
      deliveryStatus: (row.deliveryStatus ?? 'SENT') as PhoneDeliveryStatus,
      deliveryError,
    };
  }

  /** The account's number verified within the last 30 days, the latest; null when none. */
  async verifiedPhone(userId: string, now = new Date()): Promise<MyPhoneDto> {
    const row = await this.prisma.phoneVerification.findFirst({
      where: { userId, verifiedAt: { gt: new Date(now.getTime() - VERIFIED_FOR_MS) } },
      orderBy: { verifiedAt: 'desc' },
      select: { phoneE164: true, verifiedAt: true },
    });
    return {
      verified: row && {
        phone: row.phoneE164,
        phoneMasked: maskPhone(row.phoneE164),
        verifiedAt: row.verifiedAt!.toISOString(),
      },
    };
  }

  /** Inside identity's account deletion (AccountDeletionHooks): the account's codes and verifications. */
  async forgetAccount(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.phoneVerification.deleteMany({ where: { userId } });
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
  private async isReplacedCode(userId: string, context: string | null, liveId: string, code: string, now: Date): Promise<boolean> {
    const earlier = await this.prisma.phoneVerification.findMany({
      where: { userId, context, id: { not: liveId }, consumedAt: null, createdAt: { gt: new Date(now.getTime() - HOUR_MS) } },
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
   * The provider did not take the code: logged with its constant only, the row kept dead with
   * its failure (the limits skip PROVIDER_UNAVAILABLE and PROVIDER_REFUSED; the callback reads
   * NOT_ON_WHATSAPP and an unavailable WhatsApp), and the answer.
   */
  private async undeliverable(id: string, error: unknown): Promise<ApiError> {
    const code: PhoneDeliveryCode = error instanceof PhoneDeliveryError ? error.code : 'PROVIDER_UNAVAILABLE';
    this.logger.error('Phone code not delivered', {
      errorCode: code,
      ...(error instanceof PhoneDeliveryError && error.providerCode !== undefined && { code: `META_${error.providerCode}` }),
    });
    await this.prisma.phoneVerification.update({ where: { id }, data: { failure: code, expiresAt: new Date() } });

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
