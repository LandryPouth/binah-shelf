/**
 * What other API modules may use from `home` (epic 11's `## Boundaries`, story 11-07): the module,
 * for the app; the views purge and its job name, for the e2e tests (a test may import a module's
 * public seam only). Everything else is internal; no domain module imports `home`.
 */
export { HomeModule } from '../home.module.js';
export { PRODUCT_VIEW_PURGE_JOB, ReaderSignals, VIEW_KEEP_DAYS } from '../reader-signals.service.js';
export { ConnectedHomeService } from '../connected-home.service.js';
export { pickWeek } from '../picks.rules.js';
