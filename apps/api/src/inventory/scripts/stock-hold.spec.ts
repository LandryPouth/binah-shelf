import { vi } from 'vitest';
import { main, type HoldsApi } from './stock-hold.js';

const ID = '7d1f0a52-3c1e-4f43-9a55-2b1e4f7c9a10';

function fakeHolds() {
  const reserve = vi.fn(
    async (request: Parameters<HoldsApi['reserve']>[0]) => ({
      ok: true as const,
      reservations: [
        {
          id: 'r1',
          listingId: request.lines[0]!.listingId,
          quantity: request.lines[0]!.quantity,
          status: 'ACTIVE' as const,
          expiresAt: new Date(0),
        },
      ],
      expiresAt: new Date(0),
    }),
  );
  const release = vi.fn(async (_id: string) => ({
    ok: true as const,
    status: 'RELEASED' as const,
  }));
  const api: HoldsApi = { reserve, release };
  const factory = vi.fn((_minutes: number) => api);
  return { api: { reserve, release }, factory };
}

describe('stock:hold (story 05-02, development only)', () => {
  it('refused in production: nothing is built, nothing is held', async () => {
    const { api, factory } = fakeHolds();
    const lines: string[] = [];
    expect(
      await main([ID], { NODE_ENV: 'production' }, factory, (line) =>
        lines.push(line),
      ),
    ).toBe(1);
    expect(
      await main(
        ['--release', ID],
        { NODE_ENV: 'production' },
        factory,
        (line) => lines.push(line),
      ),
    ).toBe(1);
    expect(factory).not.toHaveBeenCalled();
    expect(api.reserve).not.toHaveBeenCalled();
    expect(api.release).not.toHaveBeenCalled();
    expect(lines[0]).toMatch(/Refused: NODE_ENV is production/);
  });

  it('refused with a remote DATABASE_URL in development: nothing is built, nothing is held', async () => {
    const { api, factory } = fakeHolds();
    const env = { NODE_ENV: 'development', DATABASE_URL: 'postgresql://u:p@db.example.org:5432/binah' };
    expect(await main([ID, '1'], env, factory, () => {})).toBe(1);
    expect(await main(['--release', 'r1'], env, factory, () => {})).toBe(1);
    expect(factory).not.toHaveBeenCalled();
    expect(api.reserve).not.toHaveBeenCalled();
  });

  it('holds through inventory/public with the quantity and minutes given', async () => {
    const { api, factory } = fakeHolds();
    expect(
      await main(
        ['--', ID, '2', '5'],
        { NODE_ENV: 'development' },
        factory,
        () => {},
      ),
    ).toBe(0);
    expect(factory).toHaveBeenCalledWith(5);
    expect(api.reserve).toHaveBeenCalledWith(
      expect.objectContaining({
        holderRef: 'dev-stock-hold',
        lines: [{ listingId: ID, quantity: 2 }],
      }),
    );
    expect(await main(['--release', 'r1'], {}, factory, () => {})).toBe(0);
    expect(api.release).toHaveBeenCalledWith('r1');
  });

  it('a bad call prints the usage', async () => {
    const { api, factory } = fakeHolds();
    for (const argv of [
      [],
      [ID, '0'],
      [ID, '1', '61'],
      [ID, 'x'],
      ['--release'],
    ])
      expect(await main(argv, {}, factory, () => {}), argv.join(' ')).toBe(2);
    expect(api.reserve).not.toHaveBeenCalled();
  });
});
