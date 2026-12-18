/**
 * What other API modules may use from `disputes` (story 09-04): the module to import, and what a
 * dispute ended with — the interface epic 08 (08-07) reads to execute a refund, so `disputes` never
 * calls `payments`. The owner's view (09-05) adds its reads here.
 */
export { DisputesModule } from '../disputes.module.js';
export { type DisputeOutcomeOf, outcomeOf } from '../dispute-outcome.js';
// The escalation sweep and its job's name, for the e2e of story 09-04 only (it runs the sweep at a chosen time).
export { DISPUTE_ESCALATION_JOB, DisputeSweeps } from '../dispute-sweeps.service.js';
