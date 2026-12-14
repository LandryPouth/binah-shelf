import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Epic 07's boundary (approved on 07/12/2026): `Order`, `OrderItem`, `OrderStatusHistory` (and
 * `DeliveryAddress`, story 07-04; `HandoverCodeAttempt`, story 09-01) are written by `orders` only; `Cart` and `CartItem` by `cart`
 * only. dependency-cruiser cannot see a Prisma model, so this reads the source of `src/` (as
 * inventory-writes.spec.ts does): each write through the client (`x.order.create(…)`, `update`,
 * `upsert`, `delete`, their `Many`) or in SQL (`INSERT INTO`, `UPDATE`, `DELETE FROM`). A nested
 * write (`items: { create: … }`) sits inside an `order` write, so it is caught with it. The seed
 * and the e2e tests live outside `src/`.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const WRITE = 'create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany';

/** The models each module alone writes: their client names and their tables. */
const OWNERS = [
  { owner: `orders${sep}`, client: ['order', 'orderItem', 'orderStatusHistory', 'deliveryAddress', 'handoverCodeAttempt'], tables: ['Order', 'OrderItem', 'OrderStatusHistory', 'DeliveryAddress', 'HandoverCodeAttempt'] },
  { owner: `cart${sep}`, client: ['cart', 'cartItem'], tables: ['Cart', 'CartItem'] },
] as const;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

/** Whether `text` writes one of `client` models through the client, or one of `tables` in SQL. */
export function writesModels(text: string, client: readonly string[], tables: readonly string[]): boolean {
  const viaClient = new RegExp(`\\.(?:${client.join('|')})\\s*\\.\\s*(?:${WRITE})\\s*\\(`);
  const viaSql = new RegExp(`(?:INSERT\\s+INTO|UPDATE|DELETE\\s+FROM)\\s+"(?:${tables.join('|')})"`);
  return viaClient.test(text) || viaSql.test(text);
}

describe('who writes the cart and the orders (epic 07 boundaries)', () => {
  const files = sources(SRC).map((path) => ({ path: relative(SRC, path), text: readFileSync(path, 'utf8') }));

  it('the detector sees client and SQL writes, and not reads', () => {
    expect(writesModels('await tx.order.create({ data })', ['order'], ['Order'])).toBe(true);
    expect(writesModels('tx.orderStatusHistory .createMany(', ['orderStatusHistory'], ['OrderStatusHistory'])).toBe(true);
    expect(writesModels('UPDATE "Order" SET "status" = 1', ['order'], ['Order'])).toBe(true);
    expect(writesModels('DELETE FROM "CartItem" WHERE', ['cartItem'], ['CartItem'])).toBe(true);
    expect(writesModels('await tx.order.findUnique({ where })', ['order'], ['Order'])).toBe(false);
    expect(writesModels('SELECT * FROM "Order"', ['order'], ['Order'])).toBe(false);
    // `order` is not `orderItem`'s prefix match: each name is whole.
    expect(writesModels('tx.orderItems.create(', ['order'], ['Order'])).toBe(false);
  });

  for (const { owner, client, tables } of OWNERS) {
    it(`only ${owner.slice(0, -1)} writes ${tables.join(', ')}`, () => {
      const outside = files.filter(({ path, text }) => !path.startsWith(owner) && writesModels(text, client, tables)).map(({ path }) => path);
      expect(outside).toEqual([]);
    });
  }

  it('the owners do write them (the check reads the right files)', () => {
    for (const { owner, client, tables } of OWNERS) {
      expect(files.some(({ path, text }) => path.startsWith(owner) && writesModels(text, client, tables)), owner).toBe(true);
    }
  });
});
