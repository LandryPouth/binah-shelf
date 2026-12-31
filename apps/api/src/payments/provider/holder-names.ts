import * as Sentry from '@sentry/node';
import { mmgateBaseUrl } from './provider.config.js';

/**
 * The name of a Mobile Money number's holder, as the operator knows it (story 08-05, study §4.3).
 * Its own port, apart from `PaymentProvider`: MMGate only has it in v1, with other credentials,
 * the password inside the URL's path.
 */
export type HolderAnswer = { kind: 'found'; name: string } | { kind: 'unavailable' };

export interface HolderNames {
  /** False while no operator can be asked at all: every number then waits. */
  available: boolean;
  /** `msisdn`: 9 digits. Never throws; `found` only when the operator surely named the holder. */
  holderName(msisdn: string): Promise<HolderAnswer>;
}

export const HOLDER_NAMES = Symbol('HOLDER_NAMES');

const UNAVAILABLE: HolderAnswer = { kind: 'unavailable' };

/** A name the operator gave, or null: one line, no control character, no page of text. */
function holderNameOf(raw: string | null): string | null {
  const name = (raw ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim();
  return name.length >= 2 && name.length <= 100 ? name : null;
}

/** The simulated twin: the answer is picked by the number's last digit. */
export class SimulatedHolderNames implements HolderNames {
  available = true;

  async holderName(msisdn: string): Promise<HolderAnswer> {
    if (msisdn.endsWith('9')) return UNAVAILABLE;
    return { kind: 'found', name: msisdn.endsWith('2') ? 'MBARGA PAUL' : 'NGONO MARIE' };
  }
}

/** How MMGate v1 is asked and read. */
export interface IdentityContract {
  /** The calls, in order (`INSERIDENTITE`, then `VERIFIDENTITE`): the password is in a path. */
  urls(base: string, user: string, password: string, msisdn: string): string[];
  /** The holder's name out of the answers' bodies; null for anything but a sure success. */
  read(bodies: string[]): string | null;
}

/**
 * MMGate v1's paths and answers are **not recorded in this repo** (the study names the two routes
 * and where the password goes, nothing else): none is guessed. Until it is written here from
 * MMGate's own documentation, the adapter sends nothing and no number is ever checked.
 */
export const MMGATE_IDENTITY_CONTRACT: IdentityContract | null = null;

export type IdentityFetch = (url: string, init: { method: 'GET'; redirect: 'error'; signal: AbortSignal }) => Promise<{ ok: boolean; text(): Promise<string> }>;

/**
 * MMGate v1. The URL holds the password: the calls are not traced (no Sentry breadcrumb, no span),
 * no error leaves this class (it may quote the URL), nothing here logs. A timeout, a redirect, an
 * HTTP error or an answer it cannot read is `unavailable`, never a holder.
 */
export class MmgateHolderNames implements HolderNames {
  available: boolean;

  constructor(
    private readonly user: string,
    private readonly password: string,
    private readonly baseUrl: string = mmgateBaseUrl(),
    private readonly fetcher: IdentityFetch = (url, init) => fetch(url, init),
    private readonly contract: IdentityContract | null = MMGATE_IDENTITY_CONTRACT,
    private readonly timeoutMs: number = 30_000,
  ) {
    this.available = contract !== null;
  }

  async holderName(msisdn: string): Promise<HolderAnswer> {
    const contract = this.contract;
    if (!contract) return UNAVAILABLE;
    try {
      return await Sentry.suppressTracing(async () => {
        const bodies: string[] = [];
        for (const url of contract.urls(this.baseUrl.replace(/\/+$/, ''), this.user, this.password, msisdn)) {
          // Never followed: the path, so the password, could go wherever the redirect points.
          const response = await this.fetcher(url, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(this.timeoutMs) });
          if (!response.ok) return UNAVAILABLE;
          bodies.push(await response.text());
        }
        const name = holderNameOf(contract.read(bodies));
        return name ? { kind: 'found' as const, name } : UNAVAILABLE;
      });
    } catch {
      return UNAVAILABLE;
    }
  }
}

/**
 * The holder check that goes with the payment provider (`createPaymentProvider` chose it, so
 * production never simulates). With MMGate, both v1 credentials or the API refuses to start,
 * naming the missing variables, never a value.
 */
export function createHolderNames(provider: 'mmgate' | 'simulated', env: NodeJS.ProcessEnv = process.env): HolderNames {
  if (provider === 'simulated') return new SimulatedHolderNames();
  const user = env.MMGATE_V1_USER?.trim();
  const password = env.MMGATE_V1_PASSWORD?.trim();
  if (!user || !password) {
    const missing = [!user && 'MMGATE_V1_USER', !password && 'MMGATE_V1_PASSWORD'].filter(Boolean).join(' and ');
    throw new Error(`${missing} missing: PAYMENT_PROVIDER=mmgate needs the v1 identity user of « binah-api » (a holder's name is read before the first payout)`);
  }
  return new MmgateHolderNames(user, password, mmgateBaseUrl(env));
}
