import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { SessionUser } from '../identity/public/index.js';
import { PhoneVerificationService } from './phone-verification.service.js';

/**
 * A WhatsApp code that proves `context` (`payout:<row id>`, story 08-05): a number another module
 * checks for its own purpose. Same sender, same limits, same three tries, bound to the session's
 * account, the number and the context; it never verifies the account's own phone.
 */
@Injectable()
export class PurposeCodes {
  constructor(private readonly verifications: PhoneVerificationService) {}

  /** `phoneE164` already normalised. 403 `EMAIL_NOT_CONFIRMED`, 429 limits, 422/503 delivery. */
  async send(user: SessionUser, context: string, phoneE164: string): Promise<void> {
    await this.verifications.send(user, phoneE164, context);
  }

  /**
   * `within` runs in the transaction that spends the code; `first` too, before the code's row is
   * touched (a caller's lock that comes before any row). 422 `CODE_INVALID`, 410 `CODE_DEAD`.
   */
  check(
    user: SessionUser,
    context: string,
    phoneE164: string,
    code: string,
    within: (tx: Prisma.TransactionClient) => Promise<void>,
    first?: (tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<void> {
    return this.verifications.checkFor(user, context, phoneE164, code, within, first);
  }
}
