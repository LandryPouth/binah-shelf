import { connectionHost, databaseEndpoint, sameDatabaseEndpoint } from './database-host.js';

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
});
