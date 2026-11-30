import { seedRefusal } from '../prisma/seed.js';

describe('development seed guard', () => {
  it('runs on a local database', () => {
    expect(seedRefusal('postgresql://u:p@localhost:5433/binah', {})).toBeNull();
    expect(seedRefusal('postgresql://u:p@127.0.0.1:5432/binah_test', {})).toBeNull();
  });

  it('refuses a remote database unless SEED_ALLOW=1', () => {
    expect(seedRefusal('postgresql://u:p@dpg-abc.oregon-postgres.render.com/binah', {})).toMatch(/not local/);
    expect(seedRefusal('not a url', {})).toMatch(/not a URL/);
    expect(seedRefusal('postgresql://u:p@db.example.com/binah', { SEED_ALLOW: '1' })).toBeNull();
  });

  it('refuses production even with SEED_ALLOW=1: it has its own flag, checked first', () => {
    expect(seedRefusal('postgresql://u:p@localhost:5433/binah', { NODE_ENV: 'production' })).toMatch(/production/);
    expect(seedRefusal('postgresql://u:p@db.example.com/binah', { NODE_ENV: 'production', SEED_ALLOW: '1' })).toMatch(/production/);
    expect(seedRefusal('postgresql://u:p@localhost:5433/binah', { NODE_ENV: 'production', SEED_ALLOW_PRODUCTION: '1' })).toBeNull();
  });

  it('refuses a host given as a parameter, which the driver would connect to instead', () => {
    for (const url of [
      'postgresql://u:p@localhost:5433/binah?host=dpg-abc.render.com',
      'postgresql://u:p@localhost/binah?sslmode=require&HOST=db.example.com',
      'postgresql://u:p@localhost/binah?hostaddr=10.0.0.5',
    ]) {
      expect(seedRefusal(url, {}), url).toMatch(/host/);
      expect(seedRefusal(url, { SEED_ALLOW: '1' }), url).toMatch(/host/);
    }
  });
});
