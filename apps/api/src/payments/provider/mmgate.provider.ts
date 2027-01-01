import { normalise, type ProviderAnswer, type ProviderRoute } from './normalise.js';
import { type CollectRequest, type MoneyRequest, type PaymentProvider, ProviderUnreachable } from './payment-provider.js';

/** MMGate's base (study §4); `MMGATE_BASE_URL` changes it if MMGate moves. */
export const MMGATE_BASE_URL_DEFAULT = 'https://www.mmgate.org/mmgweb';
/** The first call of the day took 8.8 s (probed 14/12): 30 s before giving up (G9). */
export const MMGATE_TIMEOUT_MS = 30_000;

export type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body?: string; redirect: 'error'; signal: AbortSignal }) => Promise<{ text(): Promise<string> }>;

/**
 * MMGate's v2 API (study §3–4): `X-Partner-Token` from `MMGATE_API_TOKEN`, held here only and
 * never logged, never in an error, never in Sentry (a thrown error names the route, never the URL
 * nor a header). Every answer goes through `normalise`; a body that is not JSON is `unknown`.
 * Never called in development or tests: only `PAYMENT_PROVIDER=mmgate` chooses it there.
 */
export class MmgateProvider implements PaymentProvider {
  readonly name = 'mmgate' as const;

  constructor(
    private readonly token: string,
    private readonly baseUrl: string = MMGATE_BASE_URL_DEFAULT,
    private readonly fetcher: Fetch = (url, init) => fetch(url, init),
    private readonly timeoutMs: number = MMGATE_TIMEOUT_MS,
  ) {
    if (!token) throw new Error('MMGATE_API_TOKEN is missing');
  }

  collect(request: CollectRequest): Promise<ProviderAnswer> {
    const body = { msisdn: request.msisdn, amount: request.amountXaf, partner_ref: request.partnerRef };
    return this.call('collect', 'POST', '/v2/collections', body, undefined, request.confirmDuplicate === true ? { 'X-MMGate-Confirm-Duplicate': '1' } : {});
  }

  disburse(request: MoneyRequest): Promise<ProviderAnswer> {
    return this.call('disburse', 'POST', '/v2/disbursements', { msisdn: request.msisdn, amount: request.amountXaf, partner_ref: request.partnerRef }, undefined, {}, request);
  }

  status(idoper: string): Promise<ProviderAnswer> {
    return this.call('status', 'GET', `/v2/transactions/${encodeURIComponent(idoper)}`, undefined, idoper);
  }

  balance(): Promise<ProviderAnswer> {
    return this.call('balance', 'GET', '/v2/balance');
  }

  private async call(route: ProviderRoute, method: 'GET' | 'POST', path: string, body?: Record<string, unknown>, asked?: string, more: Record<string, string> = {}, sent?: MoneyRequest): Promise<ProviderAnswer> {
    let text: string;
    try {
      const response = await this.fetcher(`${this.baseUrl.replace(/\/+$/, '')}${path}`, {
        method,
        headers: { 'X-Partner-Token': this.token, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...more },
        ...(body ? { body: JSON.stringify(body) } : {}),
        // Never followed: the token's header would go to wherever the redirect points.
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      text = await response.text();
    } catch (error) {
      // Never the error itself: a fetch error may quote the URL.
      const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      throw new ProviderUnreachable(timedOut ? 'timeout' : 'network');
    }
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return normalise(route, json, asked, sent);
  }
}
