import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/public/index.js';
import { ApiError } from '../../common/errors/api-error.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { SessionUser } from '../public/session-user.js';
import { secondFactorValidUntil, type SessionFacts } from '../session-facts.js';
import { SecondFactorAttempts } from './second-factor-attempts.js';
import { hashRecoveryCode, newRecoveryCodes, normaliseRecoveryCode, openSecret, sealSecret } from './second-factor-secrets.js';
import { SECOND_FACTOR_KEY } from './second-factor.tokens.js';
import { base32Encode, matchingStep, newTotpSecret, otpauthUri } from './totp.js';

/** The journal's codes (story 10-07). A line never holds a code, typed or issued. */
// The journal's codes (`AUDIT_KINDS` « security »), one constant each so the journal's scan reads them.
export const SECOND_FACTOR_ENROLLED = 'SECOND_FACTOR_ENROLLED';
export const SECOND_FACTOR_VERIFIED = 'SECOND_FACTOR_VERIFIED';
export const SECOND_FACTOR_FAILED = 'SECOND_FACTOR_FAILED';
export const SECOND_FACTOR_RECOVERY_USED = 'SECOND_FACTOR_RECOVERY_USED';
type SecondFactorLine = { action: string; after: Prisma.InputJsonObject };
export const SECOND_FACTOR_SUBJECT = 'User';

type Proof = { code: string } | { recoveryCode: string };

const wrongCode = () => new ApiError(HttpStatus.BAD_REQUEST, 'SECOND_FACTOR_INVALID', 'Code incorrect : vérifiez l’heure de votre téléphone.');
const notEnrolled = () => new ApiError(HttpStatus.CONFLICT, 'SECOND_FACTOR_NOT_ENROLLED', 'Aucune application d’authentification n’est encore enregistrée.');
/** An access token from before story 02-06 does not name its session: 401, the browser's refresh brings one that does. */
const renewFirst = () => new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Vous devez être connecté.');

/**
 * The admin's second factor (story 10-07): an authenticator app's TOTP code, or a single-use
 * recovery code, marks the caller's session for 12 hours. Five wrong codes in 15 minutes per
 * account lock it 15 minutes; every success and failure goes to the journal.
 */
@Injectable()
export class SecondFactorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly attempts: SecondFactorAttempts,
    @Inject(SECOND_FACTOR_KEY) private readonly key: Buffer,
  ) {}

  async status(user: SessionUser, session: SessionFacts | undefined): Promise<{ enrolled: boolean; validUntil: string | null }> {
    const factor = await this.prisma.secondFactor.findUnique({ where: { userId: user.id }, select: { confirmedAt: true } });
    return { enrolled: !!factor?.confirmedAt, validUntil: secondFactorValidUntil(session)?.toISOString() ?? null };
  }

  /**
   * A new pending secret each time, replacing any earlier unconfirmed one; 409 once an app is
   * confirmed. Never the earlier pending secret (review 4, P1): it is tied to no session and no
   * time, so handing it back would let anyone holding the password fetch it before the owner
   * enrols and keep valid codes after the owner scans it. A second tab or a reload after scanning
   * then needs the newest QR (follow-up story: a pending secret bound to its session, short TTL).
   */
  async setup(user: SessionUser): Promise<{ secret: string; otpauthUri: string }> {
    const secret = await this.prisma.$transaction(async (tx) => {
      const current = await this.lockFactor(tx, user.id);
      if (current?.confirmedAt) throw new ApiError(HttpStatus.CONFLICT, 'SECOND_FACTOR_ENROLLED', 'Une application d’authentification est déjà enregistrée sur ce compte.');
      const fresh = newTotpSecret();
      const sealed = sealSecret(this.key, fresh, user.id);
      const data = { secretCiphertext: Uint8Array.from(sealed.ciphertext), secretIv: Uint8Array.from(sealed.iv), confirmedAt: null, lastUsedStep: null };
      await tx.secondFactor.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data });
      return fresh;
    });
    const text = base32Encode(secret);
    return { secret: text, otpauthUri: otpauthUri(user.email, text) };
  }

  /** The first code from the app: enrols, marks the session, and returns the 10 recovery codes, once. */
  async confirm(user: SessionUser, session: SessionFacts | undefined, code: string): Promise<{ recoveryCodes: string[]; validUntil: string }> {
    const sessionId = session?.sessionId;
    if (!sessionId) throw renewFirst();
    return this.attempt(user, 'totp', async (tx, now) => {
      const factor = await this.lockFactor(tx, user.id);
      if (!factor) throw notEnrolled();
      if (factor.confirmedAt) throw new ApiError(HttpStatus.CONFLICT, 'SECOND_FACTOR_ENROLLED', 'Une application d’authentification est déjà enregistrée sur ce compte.');
      const step = matchingStep(this.open(factor), code, now.getTime(), null);
      if (step === null) return null;
      const recoveryCodes = newRecoveryCodes();
      await tx.secondFactor.update({ where: { userId: user.id }, data: { confirmedAt: now, lastUsedStep: BigInt(step) } });
      await tx.recoveryCode.deleteMany({ where: { userId: user.id } });
      await tx.recoveryCode.createMany({ data: recoveryCodes.map((recovery) => ({ userId: user.id, codeHash: hashRecoveryCode(this.key, recovery) })) });
      const validUntil = await this.markSession(tx, user.id, sessionId, now);
      await this.record(tx, user.id, { action: SECOND_FACTOR_ENROLLED, after: { recoveryCodes: recoveryCodes.length } });
      return { recoveryCodes, validUntil: validUntil.toISOString() };
    });
  }

  /** A code from the app, or a recovery code (spent), marks the session for 12 hours. */
  async verify(user: SessionUser, session: SessionFacts | undefined, proof: Proof): Promise<{ validUntil: string; recoveryCodesLeft: number }> {
    const sessionId = session?.sessionId;
    if (!sessionId) throw renewFirst();
    const method = 'code' in proof ? 'totp' : 'recovery';
    return this.attempt(user, method, async (tx, now) => {
      const factor = await this.lockFactor(tx, user.id);
      if (!factor?.confirmedAt) throw notEnrolled();
      if ('code' in proof) {
        const last = factor.lastUsedStep === null ? null : Number(factor.lastUsedStep);
        const step = matchingStep(this.open(factor), proof.code, now.getTime(), last);
        if (step === null) return null;
        await tx.secondFactor.update({ where: { userId: user.id }, data: { lastUsedStep: BigInt(step) } });
      } else {
        const typed = normaliseRecoveryCode(proof.recoveryCode);
        if (!typed) return null;
        const spent = await tx.recoveryCode.updateMany({
          where: { userId: user.id, codeHash: hashRecoveryCode(this.key, typed), usedAt: null },
          data: { usedAt: now },
        });
        if (spent.count !== 1) return null;
      }
      const recoveryCodesLeft = await tx.recoveryCode.count({ where: { userId: user.id, usedAt: null } });
      const validUntil = await this.markSession(tx, user.id, sessionId, now);
      await this.record(tx, user.id, {
        action: method === 'totp' ? SECOND_FACTOR_VERIFIED : SECOND_FACTOR_RECOVERY_USED,
        after: method === 'totp' ? {} : { recoveryCodesLeft },
      });
      return { validUntil: validUntil.toISOString(), recoveryCodesLeft };
    });
  }

  /**
   * Runs one code check under the account's limit. `check` answers `null` for a wrong code: the
   * failure is journaled (in its own transaction, since the check's rolls back) and refused.
   */
  private async attempt<T>(user: SessionUser, method: 'totp' | 'recovery', check: (tx: Prisma.TransactionClient, now: Date) => Promise<T | null>): Promise<T> {
    const attempt = this.attempts.begin(user.id);
    if (!attempt)
      // 15 minutes, or 24 hours for the third lock within a day: the real wait goes in the details.
      throw new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED', 'Trop de codes incorrects : réessayez plus tard.', {
        limit: 'secondFactor',
        retryAfterSeconds: Math.ceil(this.attempts.lockedFor(user.id) / 1000),
      });
    let result: T | null;
    try {
      result = await this.prisma.$transaction((tx) => check(tx, new Date()));
    } catch (error) {
      // Not a wrong code (no factor, already enrolled, a lost session): not a failure either.
      this.attempts.forgive(attempt);
      throw error;
    }
    if (result === null) {
      await this.prisma.$transaction((tx) => this.record(tx, user.id, { action: SECOND_FACTOR_FAILED, after: { method } }));
      throw wrongCode();
    }
    this.attempts.succeed(attempt);
    return result;
  }

  /** The account's factor row, locked: two codes checked at once cannot both spend the same step. */
  private async lockFactor(tx: Prisma.TransactionClient, userId: string) {
    await tx.$queryRaw`SELECT 1 FROM "SecondFactor" WHERE "userId" = ${userId}::uuid FOR UPDATE`;
    return tx.secondFactor.findUnique({ where: { userId } });
  }

  private open(factor: { userId: string; secretCiphertext: Uint8Array; secretIv: Uint8Array }): Buffer {
    return openSecret(this.key, { ciphertext: Buffer.from(factor.secretCiphertext), iv: Buffer.from(factor.secretIv) }, factor.userId);
  }

  /** This session only, if it is still the caller's and live: another session keeps asking. */
  private async markSession(tx: Prisma.TransactionClient, userId: string, sessionId: string, now: Date): Promise<Date> {
    const marked = await tx.session.updateManyAndReturn({
      where: { id: sessionId, userId, revokedAt: null, expiresAt: { gt: now } },
      data: { secondFactorAt: now },
      select: { expiresAt: true },
    });
    const validUntil = marked[0] && secondFactorValidUntil({ sessionId, secondFactorAt: now, sessionExpiresAt: marked[0].expiresAt }, now.getTime());
    if (!validUntil) throw renewFirst();
    return validUntil;
  }

  private record(tx: Prisma.TransactionClient, userId: string, line: SecondFactorLine): Promise<void> {
    return this.audit.record(tx, { actorId: userId, subjectType: SECOND_FACTOR_SUBJECT, subjectId: userId, ...line });
  }
}
