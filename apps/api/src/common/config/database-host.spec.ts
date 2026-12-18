import { connectionHost, databaseEndpoint, productionDatabaseHost, sameDatabaseEndpoint } from './database-host.js';

describe('database endpoints (story 13-01 review round 1)', () => {
  it('reads the direct and pooled spellings of a Neon endpoint as one', () => {
    expect(databaseEndpoint('EP-Prod-123-pooler.eu-central-1.aws.neon.tech')).toBe('ep-prod-123.eu-central-1.aws.neon.tech');
    expect(sameDatabaseEndpoint('ep-prod-123-pooler.eu-central-1.aws.neon.tech', 'ep-prod-123.eu-central-1.aws.neon.tech')).toBe(true);
    expect(sameDatabaseEndpoint('ep-prod-123.eu-central-1.aws.neon.tech.', 'EP-PROD-123.eu-central-1.aws.neon.tech')).toBe(true);
  });

  it('keeps other endpoints apart', () => {
    expect(sameDatabaseEndpoint('ep-preview-456-pooler.eu-central-1.aws.neon.tech', 'ep-prod-123.eu-central-1.aws.neon.tech')).toBe(false);
    expect(sameDatabaseEndpoint('ep-prod-123.eu-west-2.aws.neon.tech', 'ep-prod-123.eu-central-1.aws.neon.tech')).toBe(false);
    expect(sameDatabaseEndpoint('', '')).toBe(false);
  });

  it('reads the host a connection string connects to, never one a parameter overrides', () => {
    expect(connectionHost('postgresql://u:p@ep-x-pooler.eu-central-1.aws.neon.tech/binah?sslmode=require')).toBe('ep-x-pooler.eu-central-1.aws.neon.tech');
    expect(connectionHost('postgresql://u:p@localhost/binah?HOST=db.example.com')).toBeNull();
    expect(connectionHost('postgresql://u:p@localhost/binah?hostaddr=10.0.0.5')).toBeNull();
    expect(connectionHost('not a url')).toBeNull();
  });

  it('reads PRODUCTION_DB_HOST as a host, host:port or a whole URL, and anything else as malformed (review round 2)', () => {
    const host = 'ep-prod-123.eu-central-1.aws.neon.tech';
    for (const written of [host, ` ${host.toUpperCase()} `, `${host}:5432`, `postgresql://u:p@${host}/binah?sslmode=require`, `https://${host}`])
      expect(productionDatabaseHost(written), written).toBe(host);
    expect(productionDatabaseHost(undefined)).toBeUndefined();
    expect(productionDatabaseHost('   ')).toBeUndefined();
    for (const written of ['postgresql://u:p@', 'ep prod', 'ep-prod/binah', '...', 'postgresql://[bad'])
      expect(productionDatabaseHost(written), written).toBeNull();
  });
});
