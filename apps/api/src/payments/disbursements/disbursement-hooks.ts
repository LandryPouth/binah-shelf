import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import type { DisbursementKind } from '../../generated/prisma/enums.js';
import type { FailedReason, HeldReason } from './disbursement-rule.js';

/** What a disbursement became, told to its origin: `held` may come several times, `paid` or `failed` once. */
export type DisbursementOutcome = {
  id: string;
  kind: DisbursementKind;
  originId: string;
  amountXaf: number;
  /** What MMGate confirmed: a failed or held one may have a paid part. */
  paidXaf: number;
  unpaidXaf: number;
} & ({ outcome: 'paid' } | { outcome: 'failed'; reason: FailedReason } | { outcome: 'held'; reason: HeldReason | 'UNKNOWN' });

/** What 08-06 and 08-07 register for their kind of origin (story 08-14). Both run inside our transaction, under the disbursement's lock. */
export interface DisbursementHook {
  /** Asked before each call: may money still leave for this origin, to this number? Reads only, takes no lock. */
  maySend(tx: Prisma.TransactionClient, disbursement: { id: string; originId: string; msisdn: string; amountXaf: number }): Promise<boolean>;
  /** Writes the origin's own rows and ledger lines; no network. It throws: nothing of the end is written, tried again in 5 min. */
  settled(tx: Prisma.TransactionClient, outcome: DisbursementOutcome): Promise<void>;
}

/** One hook per kind, registered at start (`onModuleInit`). Without one, nothing of that kind is queued nor sent. */
@Injectable()
export class DisbursementHooks {
  private readonly hooks = new Map<DisbursementKind, DisbursementHook>();

  register(kind: DisbursementKind, hook: DisbursementHook): void {
    if (this.hooks.has(kind)) throw new Error(`A disbursement hook is already registered for ${kind}`);
    this.hooks.set(kind, hook);
  }

  get(kind: DisbursementKind): DisbursementHook | undefined {
    return this.hooks.get(kind);
  }

  kinds(): DisbursementKind[] {
    return [...this.hooks.keys()];
  }
}
