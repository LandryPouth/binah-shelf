import type { Prisma } from '../generated/prisma/client.js';
import type { City } from '../generated/prisma/enums.js';

/**
 * « Dans votre ville » of the connected home (story 11-07, module `home`), through `shops/public`:
 * how many approved shops the reader's city has, and one open now by its pickup hours (story 07-03,
 * minutes from midnight in Douala). Public facts about shops only.
 */
type Db = Pick<Prisma.TransactionClient, 'store'>;

export type CityShops = { count: number; openNow: { slug: string; name: string } | null };

/** Africa/Douala keeps UTC+1 all year. */
const DOUALA_OFFSET_MS = 60 * 60 * 1000;

/** The ISO weekday (1 = Monday) and the minute of the day, in Douala, at `now`. */
export function doualaClock(now: Date): { weekday: number; minute: number } {
  const local = new Date(now.getTime() + DOUALA_OFFSET_MS);
  return { weekday: ((local.getUTCDay() + 6) % 7) + 1, minute: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

/**
 * The approved shops of `city` and one open at `now` (its hours of today hold `now`); the shops in
 * `preferred` (the reader's own) are named first, then by name.
 */
export async function cityShops(db: Db, city: City, now: Date, preferred: readonly string[] = []): Promise<CityShops> {
  const { weekday, minute } = doualaClock(now);
  const where = { city, status: 'APPROVED' as const };
  const [count, open] = await Promise.all([
    db.store.count({ where }),
    db.store.findMany({
      where: { ...where, pickupHours: { some: { weekday, opensAt: { lte: minute }, closesAt: { gt: minute } } } },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: 50,
      select: { id: true, slug: true, name: true },
    }),
  ]);
  const first = open.find((shop) => preferred.includes(shop.id)) ?? open[0];
  return { count, openNow: first ? { slug: first.slug, name: first.name } : null };
}
