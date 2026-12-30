import type { ProviderAnswer } from './normalise.js';

/** What a collection or a payout asks: a number without its prefix (9 digits) and whole francs. */
export interface MoneyRequest {
  msisdn: string;
  amountXaf: number;
  /** Our operation's id, sent as `partner_ref` (MMGate never deduplicates on it, G2). */
  partnerRef: string;
}

/** A collection (story 08-11). */
export interface CollectRequest extends MoneyRequest {
  /** « Ask this payer again all the same »: MMGate's duplicate check (600) is off for this one request. */
  confirmDuplicate?: boolean;
}

/**
 * The provider could not be read: a timeout (30 s, G9) or the network. Whether the operation was
 * inserted is unknown: a collection is then `UNKNOWN`, never resent.
 */
export class ProviderUnreachable extends Error {
  constructor(readonly reason: 'timeout' | 'network') {
    super(`payment provider unreachable: ${reason}`);
    this.name = 'ProviderUnreachable';
  }
}

/**
 * Mobile Money behind one interface (epic 08): MMGate's v2 (`MmgateProvider`) or its simulated twin
 * (`SimulatedProvider`, G11). Each call answers `normalise`'s typed result, or throws
 * `ProviderUnreachable`; nothing above reads a raw ETAT.
 */
export interface PaymentProvider {
  /** `simulated` or `mmgate`, for logs and the start-up line. */
  readonly name: 'simulated' | 'mmgate';
  /** `POST /v2/collections`: asks the payer to pay. */
  collect(request: CollectRequest): Promise<ProviderAnswer>;
  /** `POST /v2/disbursements`: pays a number (08-06, 08-07). */
  disburse(request: MoneyRequest): Promise<ProviderAnswer>;
  /** `GET /v2/transactions/{IDOPER}`: where an operation stands. */
  status(idoper: string): Promise<ProviderAnswer>;
  /** `GET /v2/balance`: our balance (08-09). */
  balance(): Promise<ProviderAnswer>;
}

/** The Nest token of the environment's provider (`createPaymentProvider`). */
export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');
