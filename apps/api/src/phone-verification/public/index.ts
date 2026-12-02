/**
 * What other API modules may use from `phone-verification` (boundaries of epic 03): whether an
 * account verified a number, and the number rule. The sender, the codes and their table stay
 * inside: a code is sent only through this module's routes.
 */
export { PhoneVerificationModule } from '../phone-verification.module.js';
export { PhoneVerifications } from '../phone-verifications.js';
