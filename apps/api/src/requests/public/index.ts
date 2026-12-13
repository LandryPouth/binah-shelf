/**
 * What other API modules may use from `requests` (epic 11's `## Boundaries`): the module, for the
 * app and the admin desk; the owner's hiding and the sweeps, which the e2e tests run by hand (11-04). Story 11-07 adds the home's « Demande exaucée ».
 */
export { RequestsModule } from '../requests.module.js';
export { RequestModeration } from '../request-moderation.service.js';
export { RequestModerationModule } from '../request-moderation.module.js';
export { HideRequestDto } from '../requests.dto.js';
export { RequestSweeps } from '../request-sweeps.service.js';
