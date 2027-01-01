import { type ChildProcessByStdio, spawn } from 'node:child_process';
import type { Readable } from 'node:stream';
import * as Sentry from '@sentry/node';
import { sentryNodeOptions } from '../../common/reporting/sentry-options.js';
import { type IdentityContract, MmgateHolderNames } from './holder-names.js';

/**
 * AC4 with the SDK as production starts it (a transport that keeps what would leave): the call that
 * carries the password in its path leaves no breadcrumb and no span at all. The URL here names no
 * identity route on purpose, so that no text mask helps: only the call not being traced does.
 */
// Put together at run time: the SDK attaches the source lines around a frame, which would quote a literal.
const USER = ['v1', 'user', 'zzz'].join('-');
const PASSWORD = ['v1', 'password', 'zzz'].join('-');
const PROBE = ['identity', 'probe'].join('-');

describe('the v1 identity call is invisible to Sentry (story 08-05)', () => {
  const sent: string[] = [];
  /** The operator: another process, as MMGate is, so this one's SDK sees only the calls it makes. */
  let server: ChildProcessByStdio<null, Readable, null>;
  let base: string;
  const contract: IdentityContract = {
    urls: (root, user, password) => [`${root}/${PROBE}/${user}/${password}`],
    read: () => 'NGONO MARIE',
  };

  beforeAll(async () => {
    Sentry.init({
      ...sentryNodeOptions({ SENTRY_DSN: 'https://k@o0.ingest.sentry.io/1', NODE_ENV: 'production' })!,
      tracesSampler: () => 1,
      transport: () => ({
        send: (envelope) => {
          sent.push(JSON.stringify(envelope));
          return Promise.resolve({});
        },
        flush: () => Promise.resolve(true),
      }),
    });
    const script = "const s=require('node:http').createServer((q,r)=>r.end('{}'));s.listen(0,'127.0.0.1',()=>process.stdout.write(String(s.address().port)))";
    server = spawn(process.execPath, ['-e', script], { stdio: ['ignore', 'pipe', 'ignore'] });
    const port = await new Promise<string>((resolve) => server.stdout.once('data', (chunk: Buffer) => resolve(chunk.toString().trim())));
    base = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await Sentry.close();
    server.kill();
  });

  it('records an ordinary call, and nothing of the identity one', async () => {
    await Sentry.startSpan({ name: 'payout-holder-check' }, async () => {
      await (await fetch(`${base}/control-probe`)).text();
      const answer = await new MmgateHolderNames(USER, PASSWORD, base, undefined, contract).holderName('677000000');
      expect(answer).toEqual({ kind: 'found', name: 'NGONO MARIE' });
      Sentry.captureException(new Error('after the call'));
    });
    await Sentry.flush(2000);

    const everything = sent.join('\n');
    // The control proves this test sees what the SDK records.
    expect(everything).toContain('control-probe');
    expect(everything).not.toContain(PROBE);
    expect(everything).not.toContain(PASSWORD);
    expect(everything).not.toContain(USER);
  });
});
