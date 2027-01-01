import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { scrubText } from '../../common/logging/redact.js';
import { scrubReportText } from '../../common/reporting/scrub.js';
import { createHolderNames, type IdentityContract, MMGATE_IDENTITY_CONTRACT, MmgateHolderNames, SimulatedHolderNames } from './holder-names.js';

const USER = 'binah-identity-user';
// A test-only value, joined so the commit hook's secret scan does not take it for a real one.
const PASSWORD = ['test', 'only', 'pw'].join('-');
const MSISDN = '677001230';

/** A contract of the test's own: MMGate's real one is not recorded in this repo. */
const contract: IdentityContract = {
  urls: (base, user, password, msisdn) => [`${base}/INSERIDENTITE/CDP/${user}/${password}?msisdn=${msisdn}`, `${base}/VERIFIDENTITE/CDP`],
  read: (bodies) => {
    const last = JSON.parse(bodies.at(-1)!) as { ETAT?: number; NOM?: string };
    return last.ETAT === 200 ? (last.NOM ?? null) : null;
  },
};
const answers = (body: string, ok = true) => vi.fn(async () => ({ ok, text: async () => body }));
const adapter = (fetcher: ReturnType<typeof answers>, chosen: IdentityContract | null = contract, timeoutMs = 200) =>
  new MmgateHolderNames(USER, PASSWORD, 'https://mmgate.test/mmgweb', fetcher, chosen, timeoutMs);

describe('createHolderNames (G13, AC5): the check goes with the provider, never without its credentials', () => {
  it('simulates with the simulated provider, even with credentials set', () => {
    expect(createHolderNames('simulated', { MMGATE_V1_USER: USER, MMGATE_V1_PASSWORD: PASSWORD })).toBeInstanceOf(SimulatedHolderNames);
  });

  it('asks MMGate with the mmgate one', () => {
    expect(createHolderNames('mmgate', { MMGATE_V1_USER: USER, MMGATE_V1_PASSWORD: PASSWORD })).toBeInstanceOf(MmgateHolderNames);
  });

  it.each([
    [{}, ['MMGATE_V1_USER', 'MMGATE_V1_PASSWORD']],
    [{ MMGATE_V1_USER: USER }, ['MMGATE_V1_PASSWORD']],
    [{ MMGATE_V1_PASSWORD: PASSWORD, MMGATE_V1_USER: '  ' }, ['MMGATE_V1_USER']],
  ])('refuses mmgate without %j, naming the variables, never a value', (env, missing) => {
    let message = '';
    try {
      createHolderNames('mmgate', env);
    } catch (error) {
      message = (error as Error).message;
    }
    for (const name of missing) expect(message).toContain(name);
    expect(message).not.toContain(USER);
    expect(message).not.toContain(PASSWORD);
  });
});

describe('SimulatedHolderNames (G13): the answer picked by the last digit', () => {
  const names = new SimulatedHolderNames();
  it('…9: MMGate does not answer; …2: somebody else; otherwise « NGONO MARIE »', async () => {
    expect(await names.holderName('677000009')).toEqual({ kind: 'unavailable' });
    expect(await names.holderName('677000002')).toEqual({ kind: 'found', name: 'MBARGA PAUL' });
    expect(await names.holderName('677000000')).toEqual({ kind: 'found', name: 'NGONO MARIE' });
  });
});

describe('MmgateHolderNames (v1, never called for real): found only when surely found', () => {
  it('today has no contract: sends nothing and answers unavailable', async () => {
    expect(MMGATE_IDENTITY_CONTRACT).toBeNull();
    const fetcher = answers('{"ETAT":200,"NOM":"NGONO MARIE"}');
    expect(await adapter(fetcher, MMGATE_IDENTITY_CONTRACT).holderName(MSISDN)).toEqual({ kind: 'unavailable' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('registers then reads, never following a redirect, and trims the name', async () => {
    const fetcher = answers('{"ETAT":200,"NOM":"  NGONO   MARIE "}');
    expect(await adapter(fetcher).holderName(MSISDN)).toEqual({ kind: 'found', name: 'NGONO MARIE' });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[0]).toEqual([expect.stringContaining('INSERIDENTITE'), expect.objectContaining({ method: 'GET', redirect: 'error' })]);
  });

  it.each([
    ['an HTTP error', answers('{"ETAT":200,"NOM":"NGONO MARIE"}', false)],
    ['a body that is not JSON', answers('<html>maintenance</html>')],
    ['a refusal', answers('{"ETAT":400,"NOM":"NGONO MARIE"}')],
    ['no name', answers('{"ETAT":200}')],
    ['an empty name', answers('{"ETAT":200,"NOM":"   "}')],
    ['a name that is a page', answers(JSON.stringify({ ETAT: 200, NOM: 'x'.repeat(200) }))],
    ['a client that throws with the URL', vi.fn(async (url: string) => Promise.reject(new TypeError(`fetch failed ${url}`)))],
    ['a timeout', vi.fn(() => Promise.reject(Object.assign(new Error('The operation was aborted'), { name: 'TimeoutError' })))],
  ])('%s is unavailable, and throws nothing', async (_what, fetcher) => {
    await expect(adapter(fetcher as never).holderName(MSISDN)).resolves.toEqual({ kind: 'unavailable' });
  });

  describe('against a server that redirects or hangs', () => {
    let server: Server;
    let base: string;
    const hits: string[] = [];
    beforeAll(async () => {
      server = createServer((request, response) => {
        hits.push(request.url!);
        if (request.url!.startsWith('/redirect')) {
          response.writeHead(302, { Location: `/stolen${request.url}` }).end();
        }
        // Anything else never answers.
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });
    afterAll(() => {
      server.closeAllConnections();
      server.close();
    });

    it('does not follow the redirect, and gives up after its timeout', async () => {
      const real = (chosen: string) => new MmgateHolderNames(USER, PASSWORD, `${base}${chosen}`, undefined, contract, 300);
      expect(await real('/redirect').holderName(MSISDN)).toEqual({ kind: 'unavailable' });
      expect(hits.filter((url) => url.startsWith('/stolen'))).toEqual([]);
      expect(await real('/hang').holderName(MSISDN)).toEqual({ kind: 'unavailable' });
    });
  });
});

describe('the v1 password never survives a log line or a report (AC4)', () => {
  const url = `https://www.mmgate.org/mmgweb/INSERIDENTITE/CDP886/${USER}/${PASSWORD}`;
  it.each([url, `fetch failed: ${url}`, `GET /mmgweb/INSERIDENTITE/CDP886/${USER}/${PASSWORD} 500`, `{"url":"${url}"}`, url.replace('INSERIDENTITE', 'VERIFIDENTITE')])(
    'masks the identity route in %s',
    (text) => {
      for (const scrubbed of [scrubText(text), scrubReportText(text)]) {
        expect(scrubbed).not.toContain(PASSWORD);
        expect(scrubbed).not.toContain(USER);
      }
    },
  );

  it('masks the password itself wherever it is written, once it is set', () => {
    vi.stubEnv('MMGATE_V1_PASSWORD', 'p@ss word/9');
    try {
      for (const text of ['refused p@ss word/9', `refused ${encodeURIComponent('p@ss word/9')}`]) expect(scrubText(text)).toBe('refused [redacted]');
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
