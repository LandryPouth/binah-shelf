import { Injectable } from '@nestjs/common';
import { Prisma, type User } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { credentialsChangeTime } from '../account-emails.service.js';
import { NAME_MAX } from '../auth.dto.js';
import type { SocialProviderName } from './social.config.js';
import type { SocialProfile } from './social-providers.js';

/** Who a provider's profile is, for Binah. */
export type SocialMatch =
  /** Sign this account in; `passwordCleared` when linking just removed its password. */
  | { kind: 'user'; user: User; passwordCleared?: boolean }
  /** No address Binah can trust: ask for one and confirm it by link. */
  | { kind: 'needsEmail' }
  /** An unverified address that is an existing account's: no link, sign in with it first. */
  | { kind: 'emailExists' }
  /** That account already has another account of this provider: no silent switch. */
  | { kind: 'alreadyLinked' }
  /** A deleted account, or a race lost twice. */
  | { kind: 'refused' };

type Tx = Prisma.TransactionClient;

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/**
 * Finds, links or creates the account of a Google or Facebook profile (story 02-05), in
 * that order:
 * 1. a known `(provider, providerUserId)` is that account;
 * 2. an account with the same address is linked, only when the address is verified (by
 *    the provider, or by Binah's own link);
 * 3. otherwise a new account, without a password, its address verified.
 *
 * Linking an account that has a password clears it and revokes every session: whoever
 * set it (perhaps someone who signed up with this address before its owner) keeps no
 * way in. See plan.md Decisions.
 */
@Injectable()
export class SocialAccounts {
  constructor(private readonly prisma: PrismaService) {}

  async match(provider: SocialProviderName, profile: SocialProfile): Promise<SocialMatch> {
    // Two callbacks at once for one person: the unique indexes decide, the loser looks again.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await this.prisma.$transaction((tx) => this.matchIn(tx, provider, profile));
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }
    }
    return { kind: 'refused' };
  }

  private async matchIn(tx: Tx, provider: SocialProviderName, profile: SocialProfile): Promise<SocialMatch> {
    const known = await tx.socialAccount.findUnique({
      where: { provider_providerUserId: { provider, providerUserId: profile.providerUserId } },
      select: { user: true },
    });
    if (known) return known.user.deletedAt ? { kind: 'refused' } : { kind: 'user', user: known.user };

    const { email } = profile;
    if (!email) return { kind: 'needsEmail' };
    // One sign-in per address at a time: linking and creating see each other's result.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`social-email:${email}`}))`;
    const existing = await tx.user.findUnique({ where: { email } });
    if (!profile.emailVerified) return existing ? { kind: 'emailExists' } : { kind: 'needsEmail' };

    const now = new Date();
    if (!existing) {
      const user = await tx.user.create({
        data: {
          name: profile.name ?? Array.from(email.split('@')[0]!).slice(0, NAME_MAX).join(''),
          email,
          emailVerifiedAt: now,
          socialAccounts: { create: { provider, providerUserId: profile.providerUserId } },
        },
      });
      return { kind: 'user', user };
    }
    if (existing.deletedAt) return { kind: 'refused' };
    // An existing account is linked only on the word of the address's authority (Gmail,
    // a Workspace domain); any other verified address proves itself by the emailed link
    // first, as Facebook's (decision of 01/12/2026). Nothing changes on the account meanwhile.
    if (!profile.emailAuthoritative) return { kind: 'needsEmail' };
    const other = await tx.socialAccount.findUnique({
      where: { userId_provider: { userId: existing.id, provider } },
      select: { providerUserId: true },
    });
    // The same provider account, linked by a concurrent first sign-in while this one waited
    // on the lock: that is this person, not a second account.
    if (other?.providerUserId === profile.providerUserId) return { kind: 'user', user: existing };
    if (other) return { kind: 'alreadyLinked' };

    await tx.socialAccount.create({
      data: { userId: existing.id, provider, providerUserId: profile.providerUserId },
    });
    const user = await tx.user.update({
      where: { id: existing.id },
      data: {
        emailVerifiedAt: existing.emailVerifiedAt ?? now,
        ...(existing.passwordHash && { passwordHash: null, credentialsChangedAt: credentialsChangeTime(now) }),
      },
    });
    if (existing.passwordHash) {
      await tx.session.updateMany({ where: { userId: existing.id, revokedAt: null }, data: { revokedAt: now } });
      await tx.oneTimeToken.deleteMany({ where: { userId: existing.id, purpose: 'PASSWORD_RESET' } });
    }
    return { kind: 'user', user, passwordCleared: existing.passwordHash !== null };
  }
}
