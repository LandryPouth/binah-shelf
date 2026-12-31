import { vi } from 'vitest';
import { MMGATE_BASE_URL_DEFAULT, MmgateProvider, type Fetch } from './mmgate.provider.js';
import { ProviderUnreachable } from './payment-provider.js';
import { createPaymentProvider, mmgateBaseUrl } from './provider.config.js';
import { SimulatedProvider } from './simulated.provider.js';

/** A made-up token for these tests: never a real one. */
const TOKEN = 'fake-partner-tok-7q';
const request = (msisdn: string) => ({ msisdn, amountXaf: 14000, partnerRef: '7d0a3c1e-0000-4000-8000-000000000001' });

describe('createPaymentProvider (G11, G13): the environment picks the provider, production never simulates', () => {
  it('simulates by default in development and tests, even with a token set', () => {
    expect(createPaymentProvider({ NODE_ENV: 'development' }).name).toBe('simulated');
    expect(createPaymentProvider({ NODE_ENV: 'test', MMGATE_API_TOKEN: TOKEN }).name).toBe('simulated');
    expect(createPaymentProvider({ NODE_ENV: 'test', PAYMENT_PROVIDER: 'Simulated' }).name).toBe('simulated');
  });

  it('pays through MMGate only when asked outside production', () => {
    expect(createPaymentProvider({ NODE_ENV: 'development', PAYMENT_PROVIDER: 'mmgate', MMGATE_API_TOKEN: TOKEN }).name).toBe('mmgate');
    expect(() => createPaymentProvider({ NODE_ENV: 'development', PAYMENT_PROVIDER: 'mmgate' })).toThrow(/^MMGATE_API_TOKEN is missing/);
  });

  it('refuses the simulated provider in production, naming the variable', () => {
    expect(() => createPaymentProvider({ NODE_ENV: 'production', PAYMENT_PROVIDER: 'simulated', MMGATE_API_TOKEN: TOKEN })).toThrow(/PAYMENT_PROVIDER=simulated/);
    // An unset NODE_ENV counts as production.
    expect(() => createPaymentProvider({ PAYMENT_PROVIDER: 'simulated', MMGATE_API_TOKEN: TOKEN })).toThrow(/PAYMENT_PROVIDER=simulated/);
  });

  it('refuses production without MMGATE_API_TOKEN, naming it, never a value', () => {
    expect(() => createPaymentProvider({ NODE_ENV: 'production' })).toThrow(/^MMGATE_API_TOKEN is missing/);
    expect(() => createPaymentProvider({ NODE_ENV: 'production', MMGATE_API_TOKEN: '   ' })).toThrow(/^MMGATE_API_TOKEN is missing/);
    expect(createPaymentProvider({ NODE_ENV: 'production', MMGATE_API_TOKEN: TOKEN }).name).toBe('mmgate');
  });

  it('refuses a typo, and a base that is not https', () => {
    expect(() => createPaymentProvider({ NODE_ENV: 'test', PAYMENT_PROVIDER: 'mmgte' })).toThrow('PAYMENT_PROVIDER must be simulated or mmgate');
    expect(mmgateBaseUrl({})).toBe(MMGATE_BASE_URL_DEFAULT);
    expect(() => mmgateBaseUrl({ MMGATE_BASE_URL: 'http://www.mmgate.org/mmgweb' })).toThrow('MMGATE_BASE_URL must be an https URL');
    expect(() => mmgateBaseUrl({ MMGATE_BASE_URL: 'mmgate' })).toThrow('MMGATE_BASE_URL is not a URL');
    let message = '';
    try {
      createPaymentProvider({ NODE_ENV: 'production', PAYMENT_PROVIDER: 'simulated', MMGATE_API_TOKEN: TOKEN });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toContain(TOKEN);
  });
});

describe('MmgateProvider (v2, never called for real here): what it sends and how it reads', () => {
  function recorder(answer: string | (() => Promise<never>)) {
    const calls: Array<{ url: string; method: string; headers: Record<string, string>; body?: string }> = [];
    const fetcher: Fetch = async (url, init) => {
      calls.push({ url, method: init.method, headers: init.headers, ...(init.body ? { body: init.body } : {}) });
      if (typeof answer !== 'string') return answer();
      return { text: async () => answer };
    };
    return { calls, fetcher };
  }

  it('collects with the token in X-Partner-Token, the number, the amount and our ref', async () => {
    const { calls, fetcher } = recorder(JSON.stringify({ IDOPER: 'OP1', ETAT: 200 }));
    const provider = new MmgateProvider(TOKEN, 'https://mmgate.example/mmgweb/', fetcher);
    expect(await provider.collect(request('671731430'))).toEqual({ kind: 'accepted', idoper: 'OP1' });
    expect(calls).toEqual([
      {
        url: 'https://mmgate.example/mmgweb/v2/collections',
        method: 'POST',
        headers: { 'X-Partner-Token': TOKEN, Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ msisdn: '671731430', amount: 14000, partner_ref: '7d0a3c1e-0000-4000-8000-000000000001' }),
      },
    ]);
  });

  it('sends X-MMGate-Confirm-Duplicate only when asked to, and only on a collection (story 08-11)', async () => {
    const { calls, fetcher } = recorder(JSON.stringify({ IDOPER: 'OP1', ETAT: 200 }));
    const provider = new MmgateProvider(TOKEN, MMGATE_BASE_URL_DEFAULT, fetcher);
    const plain = { 'X-Partner-Token': TOKEN, Accept: 'application/json', 'Content-Type': 'application/json' };
    await provider.collect({ ...request('671731430'), confirmDuplicate: true });
    await provider.collect({ ...request('671731430'), confirmDuplicate: false });
    await provider.collect(request('671731430'));
    expect(calls.map((call) => call.headers)).toEqual([{ ...plain, 'X-MMGate-Confirm-Duplicate': '1' }, plain, plain]);
    // The header says it: the body MMGate reads is the same.
    expect(calls[0]?.body).toBe(calls[2]?.body);
    // A payout answered 600 is queued again, never confirmed by itself (08-06).
    await provider.disburse({ ...request('699000000'), ...{ confirmDuplicate: true } });
    await provider.status('OP1');
    await provider.balance();
    for (const call of calls.slice(3)) expect(call.headers).not.toHaveProperty('X-MMGate-Confirm-Duplicate');
  });

  it('reads a status by IDOPER, the IDOPER escaped in the path', async () => {
    const { calls, fetcher } = recorder(JSON.stringify({ IDOPER: 'a/b', ETATO: '400' }));
    const provider = new MmgateProvider(TOKEN, MMGATE_BASE_URL_DEFAULT, fetcher);
    expect(await provider.status('a/b')).toEqual({ kind: 'succeeded' });
    expect(calls[0]).toMatchObject({ url: `${MMGATE_BASE_URL_DEFAULT}/v2/transactions/a%2Fb`, method: 'GET' });
    expect(calls[0]).not.toHaveProperty('body');
  });

  it('pays out and reads the balance on their routes', async () => {
    const out = recorder(JSON.stringify({ ETAT: 311, capaciteMaxUneOperation: 5000 }));
    expect(await new MmgateProvider(TOKEN, MMGATE_BASE_URL_DEFAULT, out.fetcher).disburse(request('699000000'))).toEqual({ kind: 'modem_liquidity', max: 5000 });
    expect(out.calls[0]?.url).toBe(`${MMGATE_BASE_URL_DEFAULT}/v2/disbursements`);
    const balance = recorder(JSON.stringify({ ETAT: 200, SOLDE: 0 }));
    expect(await new MmgateProvider(TOKEN, MMGATE_BASE_URL_DEFAULT, balance.fetcher).balance()).toEqual({ kind: 'solde', amount: 0 });
    expect(balance.calls[0]?.url).toBe(`${MMGATE_BASE_URL_DEFAULT}/v2/balance`);
  });

  it('reads a body that is not JSON as unknown, never as success', async () => {
    const { fetcher } = recorder('<html>maintenance</html>');
    expect(await new MmgateProvider(TOKEN, MMGATE_BASE_URL_DEFAULT, fetcher).status('OP1')).toEqual({ kind: 'unknown', raw: { route: 'status', etat: null, codeInterpretation: null } });
  });

  it('a timeout or a network error is ProviderUnreachable, naming neither the URL nor the token', async () => {
    const timeout = recorder(() => Promise.reject(Object.assign(new Error(`timeout calling https://mmgate.example?token=${TOKEN}`), { name: 'TimeoutError' })));
    const network = recorder(() => Promise.reject(new TypeError(`fetch failed ${TOKEN}`)));
    const first = await new MmgateProvider(TOKEN, MMGATE_BASE_URL_DEFAULT, timeout.fetcher).collect(request('671731439')).catch((error: unknown) => error);
    const second = await new MmgateProvider(TOKEN, MMGATE_BASE_URL_DEFAULT, network.fetcher).status('OP1').catch((error: unknown) => error);
    expect(first).toBeInstanceOf(ProviderUnreachable);
    expect((first as ProviderUnreachable).reason).toBe('timeout');
    expect((second as ProviderUnreachable).reason).toBe('network');
    for (const error of [first, second]) {
      expect(JSON.stringify({ message: (error as Error).message, stack: (error as Error).stack })).not.toContain(TOKEN);
      expect((error as Error).message).not.toMatch(/https?:/);
    }
  });

  it('never follows a redirect: the token would go with it', async () => {
    const { createServer } = await import('node:http');
    const seen: Array<string | string[] | undefined> = [];
    const elsewhere = createServer((req, res) => {
      seen.push(req.headers['x-partner-token']);
      res.end(JSON.stringify({ IDOPER: 'OP1', ETATO: 400 }));
    });
    await new Promise<void>((resolve) => elsewhere.listen(0, '127.0.0.1', resolve));
    const to = `http://127.0.0.1:${(elsewhere.address() as { port: number }).port}`;
    const moved = createServer((_req, res) => res.writeHead(302, { location: to }).end());
    await new Promise<void>((resolve) => moved.listen(0, '127.0.0.1', resolve));
    try {
      const provider = new MmgateProvider(TOKEN, `http://127.0.0.1:${(moved.address() as { port: number }).port}`);
      await expect(provider.status('OP1')).rejects.toEqual(new ProviderUnreachable('network'));
      expect(seen).toEqual([]);
    } finally {
      moved.close();
      elsewhere.close();
    }
  });

  it('asks about one operation and refuses an answer about another', async () => {
    const { fetcher } = recorder(JSON.stringify({ IDOPER: 'OP2', ETATO: 400 }));
    expect(await new MmgateProvider(TOKEN, MMGATE_BASE_URL_DEFAULT, fetcher).status('OP1')).toMatchObject({ kind: 'unknown' });
  });

  it('gives up after its timeout', async () => {
    const slow: Fetch = (_url, init) =>
      new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'TimeoutError' }))));
    const error = await new MmgateProvider(TOKEN, MMGATE_BASE_URL_DEFAULT, slow, 20).collect(request('671731430')).catch((caught: unknown) => caught);
    expect(error).toEqual(new ProviderUnreachable('timeout'));
  });

  it('refuses to exist without a token', () => {
    expect(() => new MmgateProvider('')).toThrow('MMGATE_API_TOKEN is missing');
  });
});

describe('SimulatedProvider (G11): the script picked by the last digit', () => {
  it('…0: inserted, awaiting validation, then paid', async () => {
    const provider = new SimulatedProvider();
    const answer = await provider.collect(request('670000000'));
    expect(answer.kind).toBe('accepted');
    const idoper = (answer as { idoper: string }).idoper;
    expect(await provider.status(idoper)).toEqual({ kind: 'pending' });
    expect(await provider.status(idoper)).toEqual({ kind: 'succeeded' });
    expect(await provider.status(idoper)).toEqual({ kind: 'succeeded' });
  });

  it('…3: inserted, then refused on the phone', async () => {
    const provider = new SimulatedProvider();
    const { idoper } = (await provider.collect(request('670000003'))) as { idoper: string };
    expect(await provider.status(idoper)).toEqual({ kind: 'pending' });
    expect(await provider.status(idoper)).toEqual({ kind: 'cancelled' });
  });

  it('…6: probable duplicate; …9: times out', async () => {
    const provider = new SimulatedProvider();
    expect(await provider.collect(request('670000006'))).toEqual({ kind: 'duplicate' });
    await expect(provider.collect(request('670000009'))).rejects.toEqual(new ProviderUnreachable('timeout'));
  });

  it('…6 with the confirmation: the usual script, MTN and Orange (story 08-11)', async () => {
    const provider = new SimulatedProvider();
    const mtn = (await provider.collect({ ...request('670000006'), confirmDuplicate: true })) as { idoper: string };
    expect(await provider.status(mtn.idoper)).toEqual({ kind: 'pending' });
    expect(await provider.status(mtn.idoper)).toEqual({ kind: 'succeeded' });
    const orange = (await provider.collect({ ...request('690000006'), confirmDuplicate: true })) as { idoper: string };
    expect(orange).toMatchObject({ kind: 'accepted', orange: { code: '#150*47*000000#' } });
    for (let read = 0; read < 6; read++) expect(await provider.status(orange.idoper)).toEqual({ kind: 'pending' });
    expect(await provider.status(orange.idoper)).toEqual({ kind: 'succeeded' });
    expect(await provider.collect(request('690000006'))).toEqual({ kind: 'duplicate' });
  });

  it('after a restart, starts the script again rather than answer paid at once; an unknown id is not found', async () => {
    const { idoper } = (await new SimulatedProvider().collect(request('670000000'))) as { idoper: string };
    const restarted = new SimulatedProvider();
    expect(await restarted.status(idoper)).toEqual({ kind: 'pending' });
    expect(await restarted.status('OP-REAL-1')).toEqual({ kind: 'not_found' });
  });

  it('an Orange number gets a code; …0 is paid on the seventh read, …3 refused (story 08-02)', async () => {
    const provider = new SimulatedProvider();
    const answer = (await provider.collect(request('690000000'))) as { idoper: string };
    expect(answer).toMatchObject({ kind: 'accepted', orange: { code: '#150*47*000000#', amountXaf: request('690000000').amountXaf, validationSec: 180 } });
    for (let read = 0; read < 6; read++) expect(await provider.status(answer.idoper)).toEqual({ kind: 'pending' });
    expect(await provider.status(answer.idoper)).toEqual({ kind: 'succeeded' });
    const refused = (await provider.collect(request('690000003'))) as { idoper: string };
    expect(await provider.status(refused.idoper)).toEqual({ kind: 'pending' });
    expect(await provider.status(refused.idoper)).toEqual({ kind: 'cancelled' });
  });

  it('an Orange …4 is never dialed; …5 asks to type another amount; an MTN number gets no code', async () => {
    const provider = new SimulatedProvider();
    const ignored = (await provider.collect(request('690000004'))) as { idoper: string };
    for (let read = 0; read < 20; read++) expect(await provider.status(ignored.idoper)).toEqual({ kind: 'pending' });
    expect(await provider.collect(request('690000005'))).toMatchObject({ orange: { amountXaf: request('690000005').amountXaf + 100 } });
    expect(await provider.collect(request('670000000'))).not.toHaveProperty('orange');
  });

  it('pays out and reads a zero balance', async () => {
    const provider = new SimulatedProvider();
    expect((await provider.disburse(request('699000000'))).kind).toBe('accepted');
    expect(await provider.balance()).toEqual({ kind: 'solde', amount: 0 });
  });
});

describe('SimulatedProvider, payouts (story 08-14): the script picked by the last digit', () => {
  const out = (provider: SimulatedProvider, digit: number, amountXaf = 14_000) => provider.disburse({ ...request(`67173140${digit}`), amountXaf });
  const followed = async (provider: SimulatedProvider, answer: Awaited<ReturnType<SimulatedProvider['disburse']>>) => {
    expect(answer.kind).toBe('accepted');
    const { idoper } = answer as { idoper: string };
    return [await provider.status(idoper), await provider.status(idoper), await provider.status(idoper)].map(({ kind }) => kind);
  };

  it('…0: inserted (300), awaiting, then paid', async () => {
    const provider = new SimulatedProvider();
    expect(await followed(provider, await out(provider, 0))).toEqual(['pending', 'succeeded', 'succeeded']);
  });

  it('…1: above 5 000 F a 311 with that capacity; else as …0', async () => {
    const provider = new SimulatedProvider();
    expect(await out(provider, 1)).toEqual({ kind: 'modem_liquidity', max: 5000 });
    expect(await out(provider, 1, 5_001)).toEqual({ kind: 'modem_liquidity', max: 5000 });
    expect(await followed(provider, await out(provider, 1, 5_000))).toEqual(['pending', 'succeeded', 'succeeded']);
  });

  it('…2: a 311 without a capacity', async () => {
    expect(await out(new SimulatedProvider(), 2)).toEqual({ kind: 'modem_liquidity', max: null });
  });

  it('…3: inserted, then refused (403)', async () => {
    const provider = new SimulatedProvider();
    expect(await followed(provider, await out(provider, 3))).toEqual(['pending', 'cancelled', 'cancelled']);
  });

  it('…4: inserted, awaiting for ever', async () => {
    const provider = new SimulatedProvider();
    expect(await followed(provider, await out(provider, 4))).toEqual(['pending', 'pending', 'pending']);
  });

  it('…5: 305; …7: 307; …8: 310; …6: 600 whatever is sent; …9: times out', async () => {
    const provider = new SimulatedProvider();
    expect(await out(provider, 5)).toEqual({ kind: 'ceiling' });
    expect(await out(provider, 7)).toEqual({ kind: 'balance' });
    expect(await out(provider, 8)).toEqual({ kind: 'bad_number' });
    for (const amount of [14_000, 500]) expect(await out(provider, 6, amount)).toEqual({ kind: 'duplicate' });
    await expect(out(provider, 9)).rejects.toEqual(new ProviderUnreachable('timeout'));
  });

  it('a payout inserted less than 10 min ago with the same number and amount: 600, whatever the digit', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const provider = new SimulatedProvider();
      expect((await out(provider, 0)).kind).toBe('accepted');
      expect(await out(provider, 0)).toEqual({ kind: 'duplicate' });
      expect((await out(provider, 0, 13_999)).kind).toBe('accepted');
      expect((await provider.disburse(request('671731410'))).kind).toBe('accepted');
      vi.advanceTimersByTime(10 * 60_000 - 1);
      expect(await out(provider, 0)).toEqual({ kind: 'duplicate' });
      vi.advanceTimersByTime(1);
      expect((await out(provider, 0)).kind).toBe('accepted');
      // A refused one was never inserted: asked again, it is refused for the same reason.
      expect(await out(provider, 5)).toEqual({ kind: 'ceiling' });
      expect(await out(provider, 5)).toEqual({ kind: 'ceiling' });
    } finally {
      vi.useRealTimers();
    }
  });
});
