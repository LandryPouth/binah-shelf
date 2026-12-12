import { devScriptRefusal } from '../../common/dev-script-guard.js';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import type { ReleaseResult, ReserveRequest, ReserveResult } from '../stock-holds.service.js';

/** The slice of `StockHolds` the script uses, so its refusals are unit-testable. */
export interface HoldsApi {
  reserve(request: ReserveRequest): Promise<ReserveResult>;
  release(reservationId: string): Promise<ReleaseResult>;
}

const USAGE = 'Usage: stock:hold -- <listingId> [quantity=1] [minutes=15]   |   stock:hold -- --release <reservationId>';
const whole = (value: string | undefined, fallback: number) => (value === undefined ? fallback : /^\d+$/.test(value) ? Number(value) : NaN);

/**
 * `pnpm --filter api run stock:hold -- <listingId> [quantity] [minutes]` (story 05-02): holds copies
 * through `inventory/public`, as epic 07's checkout will, so a hold can be seen in the browser (the
 * seller's « Réservé », the reader's « Épuisé »); `--release <reservationId>` gives them back.
 * Development only: refused under `NODE_ENV=production` before anything is read, like the seed.
 * `holds` is a factory, called with the hold's minutes once the call is valid. Exit 0 on success,
 * 1 when refused or unavailable, 2 on a bad call.
 */
export async function main(
  argv: string[],
  env: NodeJS.ProcessEnv,
  holds: (minutes: number) => HoldsApi,
  log: (line: string) => void = (line) => process.stdout.write(`${line}\n`),
): Promise<number> {
  const refusal = devScriptRefusal('stock:hold', env);
  if (refusal) return (log(refusal), 1);
  const args = argv.filter((arg) => arg !== '--');
  if (args[0] === '--release') {
    if (args.length !== 2) return (log(USAGE), 2);
    const result = await holds(15).release(args[1]!);
    log(result.ok ? `Hold ${args[1]} ${result.status === 'RELEASED' ? 'released' : 'had expired'}.` : `Not released: ${result.reason}.`);
    return result.ok ? 0 : 1;
  }
  const [listingId, quantityArg, minutesArg] = args;
  const quantity = whole(quantityArg, 1);
  const minutes = whole(minutesArg, 15);
  if (!listingId || args.length > 3 || !(quantity >= 1 && quantity <= 999) || !(minutes >= 1 && minutes <= 60)) return (log(USAGE), 2);
  let result: ReserveResult;
  try {
    result = await holds(minutes).reserve({ holderRef: 'dev-stock-hold', idempotencyKey: randomUUID(), lines: [{ listingId, quantity }] });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return (log(`${error.message}\n${USAGE}`), 2);
  }
  if (!result.ok) {
    // A new key each run: never a repeat, so never `ENDED`.
    if (!('unavailable' in result)) throw new Error('A fresh key answered as a repeat');
    log(`Not held: ${result.unavailable.join(', ')} has not ${quantity} cop${quantity > 1 ? 'ies' : 'y'} available (published, approved shop).`);
    return 1;
  }
  const [hold] = result.reservations;
  log(`Held ${hold!.quantity} of ${hold!.listingId} until ${result.expiresAt.toISOString()} (reservation ${hold!.id}).`);
  log(`Release it: pnpm --filter api run stock:hold -- --release ${hold!.id}`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { PrismaService } = await import('../../prisma/prisma.service.js');
  const { StockHolds } = await import('../stock-holds.service.js');
  let prisma: InstanceType<typeof PrismaService> | undefined;
  try {
    process.exitCode = await main(process.argv.slice(2), process.env, (minutes) => {
      // The hold's length for this run only (StockHolds reads it when built).
      process.env.STOCK_HOLD_MINUTES = String(minutes);
      prisma = new PrismaService();
      return new StockHolds(prisma);
    });
  } finally {
    await prisma?.$disconnect();
  }
}
