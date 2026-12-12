import { Injectable } from '@nestjs/common';
import { normalizeCameroonPhone } from '../common/phone/cameroon-phone.js';
import { PhoneVerificationService } from './phone-verification.service.js';

/** What another module may ask of `phone-verification` (shops, before an application is sent). */
@Injectable()
export class PhoneVerifications {
  constructor(private readonly verifications: PhoneVerificationService) {}

  /** A verification of `phoneE164` by `userId`, less than 30 days old. */
  isVerified(userId: string, phoneE164: string): Promise<boolean> {
    return this.verifications.isVerified(userId, phoneE164);
  }

  /** The typed number as E.164 (Cameroon), or null: the same rule as the code request. */
  normalize(typed: string): string | null {
    return normalizeCameroonPhone(typed);
  }
}
