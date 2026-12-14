/**
 * What other API modules may use from `requests` (epic 11's `## Boundaries`): the module, for the
 * app and the admin desk; the owner's hiding. The sweeps and their page size are here as
 * `listings/public` exposes its photo cleanup and `identity/public` its session cleanup: the e2e
 * tests run them by hand, and a test may import a module's public seam only (`lint:deps`).
 * Story 11-07 adds the home's « Demande exaucée ».
 */
export { RequestsModule } from '../requests.module.js';
export { RequestModeration } from '../request-moderation.service.js';
export { RequestModerationModule } from '../request-moderation.module.js';
export { HideRequestDto } from '../requests.dto.js';
export { FOUND_BATCH, RequestSweeps } from '../request-sweeps.service.js';
export { type FoundRequest, lastRequestCity, latestFoundRequest } from '../home-read.js';
