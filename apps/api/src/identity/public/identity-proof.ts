import { Injectable, Module } from '@nestjs/common';
import type { JwtClaims } from '@nestjs/authentication';
import type { SessionUser } from './session-user.js';

type Proof = (user: SessionUser, claims: JwtClaims, current: string | undefined, clientIp: string) => Promise<void>;

/**
 * « Is it really the owner at the keyboard? », for another module's sensitive write (story 08-05: a
 * shop's payout number): the rule of a password change and an account deletion. An account with a
 * password gives it (400 `INVALID_CREDENTIALS`; a wrong one counts as a failed sign-in, then 429);
 * one without must have signed in with Google or Facebook less than 10 minutes ago on this session
 * (403 `REAUTH_REQUIRED`). A stolen session alone never passes. Identity registers the check; asked
 * before it did, it throws: nothing passes unproven.
 */
@Injectable()
export class IdentityProof {
  private check?: Proof;

  use(check: Proof): void {
    this.check = check;
  }

  async prove(user: SessionUser, claims: JwtClaims, current: string | undefined, clientIp: string): Promise<void> {
    if (!this.check) throw new Error('IdentityProof: identity has not registered its check');
    await this.check(user, claims, current, clientIp);
  }
}

/** Imported by `IdentityModule` and by each module that asks for the proof: one instance. */
@Module({ providers: [IdentityProof], exports: [IdentityProof] })
export class IdentityProofModule {}
