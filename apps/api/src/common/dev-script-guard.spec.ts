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
    const production = 'ep-prod-999.eu-central-1.aws.neon.tech';
    expect(devScriptRefusal('stock:hold', { DATABASE_URL: remote, [REMOTE_DB_OPT_IN]: '1', PRODUCTION_DB_HOST: production })).toBeNull();
    expect(devScriptRefusal('stock:hold', { DATABASE_URL: remote, [REMOTE_DB_OPT_IN]: 'yes', PRODUCTION_DB_HOST: production })).not.toBeNull();
    // Production stays refused even with the opt-in.
    expect(devScriptRefusal('stock:hold', { NODE_ENV: 'production', DATABASE_URL: remote, [REMOTE_DB_OPT_IN]: '1' })).not.toBeNull();
  });

  // Story 13-01 review round 1, P2: the opt-in alone never reaches production.
  it('with the opt-in, refuses a remote database while PRODUCTION_DB_HOST is unset, and production in either spelling', () => {
    expect(devScriptRefusal('stock:hold', { DATABASE_URL: remote, [REMOTE_DB_OPT_IN]: '1' })).toMatch(/PRODUCTION_DB_HOST is unset/);
    for (const named of ['ep-quiet-sky-123.eu-central-1.aws.neon.tech', 'ep-quiet-sky-123-pooler.eu-central-1.aws.neon.tech'])
      expect(devScriptRefusal('stock:hold', { DATABASE_URL: remote, [REMOTE_DB_OPT_IN]: '1', PRODUCTION_DB_HOST: named }), named).toMatch(/production database/);
    const pooled = remote.replace('ep-quiet-sky-123.', 'ep-quiet-sky-123-pooler.');
    expect(devScriptRefusal('stock:hold', { DATABASE_URL: pooled, [REMOTE_DB_OPT_IN]: '1', PRODUCTION_DB_HOST: 'ep-quiet-sky-123.eu-central-1.aws.neon.tech' })).toMatch(/production database/);
  });

  it('no DATABASE_URL: nothing to reach, not refused here', () => {
    expect(devScriptRefusal('stock:hold', {})).toBeNull();
  });

  it('reads PRODUCTION_DB_HOST in any spelling, and refuses a malformed one even on a local database (review round 2)', () => {
    const host = 'ep-prod-123.eu-central-1.aws.neon.tech';
    const pooled = `postgresql://u:p@${host.replace('ep-prod-123', 'ep-prod-123-pooler')}/binah`;
    for (const written of [`${host}:5432`, `postgresql://u:p@${host}/binah`, `https://${host}`])
      expect(devScriptRefusal('stock:hold', { DATABASE_URL: pooled, [REMOTE_DB_OPT_IN]: '1', PRODUCTION_DB_HOST: written }), written).toMatch(/production database/);
    expect(devScriptRefusal('stock:hold', { DATABASE_URL: 'postgresql://u:p@localhost:5433/binah', PRODUCTION_DB_HOST: 'ep prod' })).toMatch(/PRODUCTION_DB_HOST is not a hostname/);
  });
});
