import { describe, expect, it, vi } from 'vitest';
import type { DiscoverDto } from './discover.dto.js';
import { DISCOVER_MAX_AGE_S, DiscoverService } from './discover.service.js';
import { RecentSales } from './recent-sales.js';

const EMPTY: DiscoverDto = { popular: [], rayons: [] };
const T0 = Date.parse('2026-12-13T12:00:00Z');

/** The service with its read replaced: only the 60 s reuse is under test (story 16-03). */
function service() {
  const discover = new DiscoverService({} as never, new RecentSales());
  const read = vi.spyOn(discover, 'discover').mockImplementation(() => Promise.resolve(EMPTY));
  return { discover, read };
}

describe('DiscoverService.cached (story 16-03)', () => {
  it('reads once and reuses the shelves for 60 s', async () => {
    const { discover, read } = service();
    const first = discover.cached(T0);
    expect(discover.cached(T0 + DISCOVER_MAX_AGE_S * 1000 - 1)).toBe(first);
    expect(read).toHaveBeenCalledTimes(1);
    await first;
  });

  it('reads again once the 60 s are over', async () => {
    const { discover, read } = service();
    const first = discover.cached(T0);
    const later = discover.cached(T0 + DISCOVER_MAX_AGE_S * 1000);
    expect(later).not.toBe(first);
    expect(read).toHaveBeenCalledTimes(2);
    expect(read.mock.calls[1]![0]).toEqual(new Date(T0 + DISCOVER_MAX_AGE_S * 1000));
    await Promise.all([first, later]);
  });

  it('does not keep a failed read: the next call reads again', async () => {
    const { discover, read } = service();
    read.mockImplementationOnce(() => Promise.reject(new Error('down')));
    await expect(discover.cached(T0)).rejects.toThrow('down');
    await expect(discover.cached(T0 + 1)).resolves.toBe(EMPTY);
    expect(read).toHaveBeenCalledTimes(2);
  });
});
