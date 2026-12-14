/**
 * What other API modules may use from `phone-verification` (boundaries of epic 03): whether an
 * account verified a number, and the number rule; for `admin` only, the callback requests
 * and the owners' verified numbers (story 03-04). The sender, the codes and their table stay inside: a code is sent only through
 * this module's routes.
 */
export { PhoneVerificationModule } from '../phone-verification.module.js';
export { PhoneVerifications } from '../phone-verifications.js';
export { PhoneCallbacksModule } from '../phone-callbacks.module.js';
export { PhoneCallbacks, CALLBACK_QUEUE_MAX } from '../phone-callbacks.js';
export { CallbackRequestDto, CallbackRequestListDto } from '../phone-callbacks.dto.js';
export { VerifiedPhones, VerifiedPhonesModule, type PhoneOfAccount } from '../verified-phones.js';
export { PhoneVerifiedHooks, PhoneVerifiedHooksModule, lockNumberFacts, type PhoneVerifiedHook } from '../phone-verified-hooks.js';
// The guichet's masked number (`+237 6•• •• •• 12`), for the owner's « Journal » (story 10-02): the masking stays the verification's.
export { maskPhone } from '../../common/phone-messages/phone-mask.js';
