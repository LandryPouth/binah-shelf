/**
 * What other API modules may use from `disputes` (story 09-04): the module to import, and what a
 * dispute ended with — the interface epic 08 (08-07) reads to execute a refund, so `disputes` never
 * calls `payments`. The owner's view (09-05) adds its reads here.
 */
export { DisputesModule } from '../disputes.module.js';
export { type DisputeOutcomeOf, outcomeOf } from '../dispute-outcome.js';
