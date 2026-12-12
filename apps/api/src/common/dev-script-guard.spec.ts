import { devScriptRefusal, REMOTE_DB_OPT_IN } from './dev-script-guard.js';

describe('devScriptRefusal (review 07-06 P3): a development script never writes to a remote database by accident', () => {
  const local = 'postgresql://binah:secret@localhost:5433/binah';
  const remote = 'postgresql://binah:secret@ep-quiet-sky-123.eu-central-1.aws.neon.tech/binah?sslmode=require';

  it('refuses under NODE_ENV=production, whatever the URL', () => {
    expect(devScriptRefusal('order:mark-paid', { NODE_ENV: 'production', DATABASE_URL: local })).toMatch(/Refused: NODE_ENV is production/);
  });

  it('refuses a non-local DATABASE_URL in development, and names the host, never the secret', () => {
    const refusal = devScriptRefusal('order:mark-paid', { NODE_ENV: 'development', DATABASE_URL: remote });
    expect(refusal).toMatch(/Refused: DATABASE_URL points to ep-quiet-sky-123\.eu-central-1\.aws\.neon\.tech/);
    expect(refusal).not.toMatch(/secret/);
  });

  it('refuses an unreadable DATABASE_URL', () => {
    expect(devScriptRefusal('stock:hold', { DATABASE_URL: 'not a url' })).toMatch(/cannot be read/);
  });

  it('lets a local database through, and a remote one only with the explicit opt-in', () => {
    for (const host of ['localhost', '127.0.0.1', '[::1]', 'postgres', 'binah-postgres'])
      expect(devScriptRefusal('stock:hold', { DATABASE_URL: `postgresql://u:p@${host}:5432/binah` }), host).toBeNull();
    expect(devScriptRefusal('stock:hold', { DATABASE_URL: remote, [REMOTE_DB_OPT_IN]: '1' })).toBeNull();
    expect(devScriptRefusal('stock:hold', { DATABASE_URL: remote, [REMOTE_DB_OPT_IN]: 'yes' })).not.toBeNull();
    // Production stays refused even with the opt-in.
    expect(devScriptRefusal('stock:hold', { NODE_ENV: 'production', DATABASE_URL: remote, [REMOTE_DB_OPT_IN]: '1' })).not.toBeNull();
  });

  it('no DATABASE_URL: nothing to reach, not refused here', () => {
    expect(devScriptRefusal('stock:hold', {})).toBeNull();
  });
});
