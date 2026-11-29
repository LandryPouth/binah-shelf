import { seedRefusal } from '../prisma/seed.js';

describe('development seed guard', () => {
  it('runs on a local database', () => {
    expect(seedRefusal('postgresql://u:p@localhost:5433/binah', {})).toBeNull();
    expect(seedRefusal('postgresql://u:p@127.0.0.1:5432/binah_test', {})).toBeNull();
  });

  it('refuses a remote database or production, unless SEED_ALLOW=1', () => {
    expect(seedRefusal('postgresql://u:p@dpg-abc.oregon-postgres.render.com/binah', {})).toMatch(/not local/);
    expect(seedRefusal('postgresql://u:p@localhost:5433/binah', { NODE_ENV: 'production' })).toMatch(/production/);
    expect(seedRefusal('not a url', {})).toMatch(/not a URL/);
    expect(seedRefusal('postgresql://u:p@db.example.com/binah', { SEED_ALLOW: '1' })).toBeNull();
  });
});
