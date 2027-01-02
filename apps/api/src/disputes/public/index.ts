/**
 * What other API modules may use from `disputes` (story 09-04): the module to import, and what a
 * dispute ended with — the interface epic 08 (08-07) reads to execute a refund, so `disputes` never
 * calls `payments`. The owner's view (09-05) adds its reads here.
 */
export { DisputesModule } from '../disputes.module.js';
export { type DisputeOutcomeOf, openOn, outcomeOf, outcomesOf, settledForGood } from '../dispute-outcome.js';
// Story 18-04: the orders a dispute refunded whole, marked on their ratings.
export { fullRefundsAmong } from '../full-refunds.js';
// Story 08-13: until when a problem can be reported, for the line that says where the money stands.
export { handoverWindowEnd } from '../dispute-window.js';
// Story 09-05: the owner's « Litiges » (list, read, decide), for `admin/disputes.controller.ts`.
export { OwnerDisputes } from '../owner-disputes.service.js';
export { OwnerDisputesModule } from '../owner-disputes.module.js';
export { DecideDisputeDto, OwnerDisputeCountDto, OwnerDisputeDto, OwnerDisputeListDto } from '../owner-disputes.dto.js';
// The escalation sweep and its job's name, for the e2e of story 09-04 only (it runs the sweep at a chosen time).
export { DISPUTE_ESCALATION_JOB, DisputeSweeps } from '../dispute-sweeps.service.js';
// Story 08-13, for its e2e only: an opening at a chosen time (the API's clock).
export { DisputesService } from '../disputes.service.js';
// Story 18-01: what `reputation` reads of a dispute (an order's verdicts, the decisions against a party).
export { decisionsAgainst, disputeVerdicts, type DisputeVerdict, type LostDispute } from '../reliability-facts.js';
