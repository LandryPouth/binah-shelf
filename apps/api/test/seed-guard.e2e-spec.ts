import { vi } from 'vitest';
import { seedRefusal, seedShop, seedWorks } from '../prisma/seed.js';

describe('development seed guard', () => {
  it('runs on a local database', () => {
    expect(seedRefusal('postgresql://u:p@localhost:5433/binah', {})).toBeNull();
    expect(
      seedRefusal('postgresql://u:p@127.0.0.1:5432/binah_test', {}),
    ).toBeNull();
  });

  it('refuses a remote database unless SEED_ALLOW=1', () => {
    expect(
      seedRefusal(
        'postgresql://u:p@dpg-abc.oregon-postgres.render.com/binah',
        {},
      ),
    ).toMatch(/not local/);
    expect(seedRefusal('not a url', {})).toMatch(/not a URL/);
    expect(
      seedRefusal('postgresql://u:p@db.example.com/binah', {
        SEED_ALLOW: '1',
        PRODUCTION_DB_HOST: 'ep-prod-123.eu-central-1.aws.neon.tech',
      }),
    ).toBeNull();
  });

  // Review 13-01 round 1, P2: a machine that cannot tell production apart never seeds a remote base.
  it('refuses a remote database while PRODUCTION_DB_HOST is unset, whatever NODE_ENV says', () => {
    for (const env of [{ SEED_ALLOW: '1' }, { SEED_ALLOW: '1', NODE_ENV: 'development' }, { SEED_ALLOW: '1', PRODUCTION_DB_HOST: '  ' }])
      expect(seedRefusal('postgresql://u:p@ep-prod-123.eu-central-1.aws.neon.tech/binah', env), JSON.stringify(env)).toMatch(/PRODUCTION_DB_HOST is unset/);
    expect(seedRefusal('postgresql://u:p@localhost:5433/binah', { SEED_ALLOW: '1' })).toBeNull();
  });

  // Review 13-01 round 1, P2: Neon's default string uses the pooled host of the same endpoint.
  it('never seeds production through its pooled host either', () => {
    const cases = [
      ['ep-prod-123.eu-central-1.aws.neon.tech', 'ep-prod-123-pooler.eu-central-1.aws.neon.tech'],
      ['ep-prod-123-pooler.eu-central-1.aws.neon.tech', 'ep-prod-123.eu-central-1.aws.neon.tech'],
    ];
    for (const [named, used] of cases)
      expect(
        seedRefusal(`postgresql://u:p@${used}/binah?sslmode=require`, { PRODUCTION_DB_HOST: named, SEED_ALLOW: '1' }),
        `${named} / ${used}`,
      ).toMatch(/production database/);
    expect(
      seedRefusal('postgresql://u:p@ep-preview-456-pooler.eu-central-1.aws.neon.tech/binah', {
        PRODUCTION_DB_HOST: 'ep-prod-123.eu-central-1.aws.neon.tech',
        SEED_ALLOW: '1',
      }),
    ).toBeNull();
  });

  it('refuses production even with SEED_ALLOW=1: it has its own flag, checked first', () => {
    expect(
      seedRefusal('postgresql://u:p@localhost:5433/binah', {
        NODE_ENV: 'production',
      }),
    ).toMatch(/production/);
    expect(
      seedRefusal('postgresql://u:p@db.example.com/binah', {
        NODE_ENV: 'production',
        SEED_ALLOW: '1',
      }),
    ).toMatch(/production/);
    expect(
      seedRefusal('postgresql://u:p@localhost:5433/binah', {
        NODE_ENV: 'production',
        SEED_ALLOW_PRODUCTION: '1',
      }),
    ).toBeNull();
  });

  it('never seeds the production database host, whatever flag is set (story 13-01)', () => {
    const production = { PRODUCTION_DB_HOST: 'ep-prod-123.eu-central-1.aws.neon.tech' };
    for (const env of [
      production,
      { ...production, SEED_ALLOW: '1' },
      { ...production, NODE_ENV: 'production', SEED_ALLOW: '1', SEED_ALLOW_PRODUCTION: '1' },
    ]) {
      expect(
        seedRefusal('postgresql://u:p@EP-PROD-123.eu-central-1.aws.neon.tech/binah?sslmode=require', env),
        JSON.stringify(env),
      ).toMatch(/production database/);
    }
    expect(
      seedRefusal('postgresql://u:p@ep-preview-456.eu-central-1.aws.neon.tech/binah', { ...production, SEED_ALLOW: '1' }),
    ).toBeNull();
  });

  it('reads PRODUCTION_DB_HOST pasted as host:port, a whole URL or https, and refuses a malformed one (review round 2)', () => {
    const host = 'ep-prod-123.eu-central-1.aws.neon.tech';
    const pooled = `postgresql://u:p@${host.replace('ep-prod-123', 'ep-prod-123-pooler')}/binah`;
    for (const written of [`${host}:5432`, `postgresql://u:p@${host}/binah`, `https://${host}`])
      expect(seedRefusal(pooled, { PRODUCTION_DB_HOST: written, SEED_ALLOW: '1' }), written).toMatch(/never seeded/);
    expect(seedRefusal('postgresql://u:p@localhost:5433/binah', { PRODUCTION_DB_HOST: 'ep prod' })).toMatch(/PRODUCTION_DB_HOST is not a hostname/);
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

describe('development seed shops', () => {
  type Row = {
    id: string;
    slug: string;
    ownerId: string | null;
    name: string;
    status: string;
  };
  /** The three store calls the seed makes, on an in-memory table. */
  function table(rows: Row[]) {
    const store = {
      findUnique: vi.fn(
        async ({ where }: { where: { slug: string } }) =>
          rows.find((row) => row.slug === where.slug) ?? null,
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: { slug: string; name: string; status: string };
        }) => {
          const row = { id: `new-${data.slug}`, ownerId: null, ...data };
          rows.push(row);
          return row;
        },
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<Row>;
        }) =>
          Object.assign(
            rows.find((row) => row.id === where.id)!,
            data,
          ),
      ),
    };
    return store;
  }
  const PAGE_237 = {
    slug: 'page-237',
    name: 'Page 237',
    district: 'Bastos',
    city: 'YAOUNDE' as const,
  };

  it('creates a missing shop, and brings an ownerless one back to the seed values', async () => {
    const rows: Row[] = [
      {
        id: 's-1',
        slug: 'page-237',
        ownerId: null,
        name: 'Ancien nom',
        status: 'APPROVED',
      },
    ];
    const store = table(rows);
    expect(await seedShop(store as never, PAGE_237)).toBe('s-1');
    expect(rows[0]).toMatchObject({
      name: 'Page 237',
      district: 'Bastos',
      status: 'APPROVED',
      textLang: 'fr',
    });
    expect(
      await seedShop(store as never, {
        ...PAGE_237,
        slug: 'feuillets',
        name: 'Feuillets',
      }),
    ).toBe('new-feuillets');
    expect(rows[1]).toMatchObject({
      slug: 'feuillets',
      ownerId: null,
      status: 'APPROVED',
      textLang: 'fr',
    });
  });

  it('seed has fr: every seeded shop’s texts and every seeded summary are French (story 12-06)', () => {
    const works = seedWorks().map((row) => row.work);
    expect(works.filter((w) => w.summary).length).toBeGreaterThan(0);
    for (const work of works) expect(work.summaryLang).toBe(work.summary ? 'fr' : null);
  });

  it('leaves a slug an account holds as it is, and warns', async () => {
    const application = {
      id: 's-2',
      slug: 'page-237',
      ownerId: 'u-1',
      name: 'Page 237',
      status: 'PENDING',
    };
    const store = table([{ ...application }]);
    const warn = vi.fn();
    expect(
      await seedShop(store as never, { ...PAGE_237, name: 'Autre nom' }, warn),
    ).toBeNull();
    expect(store.update).not.toHaveBeenCalled();
    expect(store.create).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('page-237'));
  });
});
