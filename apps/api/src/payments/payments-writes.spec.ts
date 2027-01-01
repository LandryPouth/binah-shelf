import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Epic 08's boundaries that dependency-cruiser cannot see (story 08-01), read from the source of
 * `src/`: `PaymentIntent`, `ProviderOperation`, `Disbursement` and `MoneyOutGate` are written by
 * `payments` only; money is sent (`disburse`) by the disbursement job only (story 08-14); a raw MMGate code
 * (`ETAT`, `ETATO`) is read by `normalise` only (gap G8); the token's variable by the provider's
 * configuration only (gap G13); an order is paid only by `orders` itself, its dev script and the
 * payment's settlement (rule A4: no controller reaches `markPaid`). And story 08-05's `PayoutNumber`,
 * where money goes, is written by `payments` only.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const WRITE = 'create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany';
const WRITES = new RegExp(`\\.(?:paymentIntent|providerOperation|disbursement|moneyOutGate)\\s*\\.\\s*(?:${WRITE})\\s*\\(|(?:INSERT\\s+INTO|UPDATE|DELETE\\s+FROM)\\s+"(?:PaymentIntent|ProviderOperation|Disbursement|MoneyOutGate)"`);
/** A call that sends money (story 08-14): through the job alone. */
const DISBURSE = /\.disburse\s*\(|\[\s*['"`]disburse['"`]\s*\]/;
/** A field access or a quoted key: `body.ETAT`, `['ETATO']`, `'ETATO' in body`. Comments and log words do not match. */
const RAW_CODE = /\.ETATO?\b|['"`]ETATO?['"`]/;
const MARK_PAID = /\.markPaid(?:In)?\s*\(/;
/** The escrow's work list (story 08-04): through the client, a relation of another model, or SQL. */
const ESCROW_WRITES = new RegExp(`\\.orderEscrow\\s*\\.\\s*(?:${WRITE})\\s*\\(|\\b(?:escrows?|shopEscrows)\\s*:\\s*\\{\\s*(?:${WRITE}|connect|connectOrCreate|set|disconnect)\\b|(?:INSERT\\s+INTO|UPDATE|DELETE\\s+FROM)\\s+"OrderEscrow"`);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

const files = sources(SRC).map((path) => ({ path: relative(SRC, path).split(sep).join('/'), text: readFileSync(path, 'utf8') }));
const matching = (pattern: RegExp) => files.filter(({ text }) => pattern.test(text)).map(({ path }) => path).sort();

describe('who touches a payment (epic 08 boundaries)', () => {
  it('the detectors see what they look for, and not its look-alikes', () => {
    expect(WRITES.test('tx.providerOperation.update({')).toBe(true);
    expect(WRITES.test('UPDATE "ProviderOperation" SET')).toBe(true);
    expect(WRITES.test('tx.paymentIntent.findFirst({')).toBe(false);
    expect(WRITES.test('tx.disbursement.updateMany({')).toBe(true);
    expect(WRITES.test('INSERT INTO "Disbursement" (')).toBe(true);
    expect(WRITES.test('tx.disbursement.findMany({')).toBe(false);
    expect(DISBURSE.test('await this.provider.disburse({ msisdn })')).toBe(true);
    expect(DISBURSE.test('this.book.decide(disburseAnswer)')).toBe(false);
    expect(DISBURSE.test("await this.provider['disburse']({ msisdn })")).toBe(true);
    expect(DISBURSE.test('await provider[ "disburse" ](request)')).toBe(true);
    expect(DISBURSE.test("route === 'disburse'")).toBe(false);
    expect(DISBURSE.test("['collect', 'disburse']")).toBe(false);
    expect(RAW_CODE.test('numeric(body.ETATO)')).toBe(true);
    expect(RAW_CODE.test("body['ETAT']")).toBe(true);
    expect(RAW_CODE.test('// ETAT 400 is « réussie »')).toBe(false);
    expect(MARK_PAID.test('await this.orders.markPaidIn(tx, id, now)')).toBe(true);
  });

  it('only payments writes PaymentIntent, ProviderOperation, Disbursement and MoneyOutGate', () => {
    const writers = matching(WRITES);
    expect(writers.length).toBeGreaterThan(0);
    expect(writers.filter((path) => !path.startsWith('payments/'))).toEqual([]);
  });

  it('only the disbursement job sends money', () => {
    expect(matching(DISBURSE)).toEqual(['payments/disbursements/disbursement-job.service.ts']);
  });

  it('only payments writes OrderEscrow', () => {
    expect(ESCROW_WRITES.test('tx.orderEscrow.create({')).toBe(true);
    expect(ESCROW_WRITES.test('escrow: { create: {} }')).toBe(true);
    expect(ESCROW_WRITES.test('shopEscrows: { connect: {} }')).toBe(true);
    expect(ESCROW_WRITES.test('tx.orderEscrow.findUnique({')).toBe(false);
    const writers = matching(ESCROW_WRITES);
    expect(writers.length).toBeGreaterThan(0);
    expect(writers.filter((path) => !path.startsWith('payments/'))).toEqual([]);
  });

  it('only payments writes Refund and RefundItem (story 08-07)', () => {
    const refunds = new RegExp(`\\.(?:refund|refundItem)\\s*\\.\\s*(?:${WRITE})\\s*\\(|(?:INSERT\\s+INTO|UPDATE|DELETE\\s+FROM)\\s+"Refund(?:Item)?"`);
    expect(refunds.test('tx.refund.updateMany({')).toBe(true);
    expect(refunds.test('tx.refundItem.createMany({')).toBe(true);
    expect(refunds.test('INSERT INTO "RefundItem" (')).toBe(true);
    expect(refunds.test('tx.refund.findMany({')).toBe(false);
    const writers = matching(refunds);
    expect(writers.length).toBeGreaterThan(0);
    expect(writers.filter((path) => !path.startsWith('payments/'))).toEqual([]);
  });

  it('only payments writes PayoutNumber (story 08-05)', () => {
    const payout = new RegExp(`\\.payoutNumber\\s*\\.\\s*(?:${WRITE})\\s*\\(|(?:INSERT\\s+INTO|UPDATE|DELETE\\s+FROM)\\s+"PayoutNumber"`);
    expect(payout.test('tx.payoutNumber.updateMany({')).toBe(true);
    const writers = matching(payout);
    expect(writers.length).toBeGreaterThan(0);
    expect(writers.filter((path) => !path.startsWith('payments/'))).toEqual([]);
  });

  it('only payments writes ReconciliationRun (story 08-09), and the comparison moves no money', () => {
    const runs = new RegExp(`\\.reconciliationRun\\s*\\.\\s*(?:${WRITE})\\s*\\(|(?:INSERT\\s+INTO|UPDATE|DELETE\\s+FROM)\\s+"ReconciliationRun"`);
    expect(runs.test('tx.reconciliationRun.create({')).toBe(true);
    const writers = matching(runs);
    expect(writers).toEqual(['payments/reconciliation/reconciliation.service.ts']);
    const comparison = files.filter(({ path }) => path.startsWith('payments/reconciliation'));
    expect(comparison.length).toBeGreaterThan(3);
    // Nothing of it calls the provider but `balance`, books an entry, nor writes another table.
    const moves = new RegExp(`\\.(?:collect|disburse|status)\\s*\\(|ledger\\.post|\\.(?!reconciliationRun\\b)[a-zA-Z]+\\s*\\.\\s*(?:${WRITE})\\s*\\(`);
    expect(moves.test('tx.order.update({')).toBe(true);
    expect(moves.test('tx.reconciliationRun.update({')).toBe(false);
    expect(comparison.filter(({ text }) => moves.test(text)).map(({ path }) => path)).toEqual([]);
  });

  it('only payments writes Payout (story 08-06)', () => {
    const payouts = new RegExp(`\\.payout\\s*\\.\\s*(?:${WRITE})\\s*\\(|(?:INSERT\\s+INTO|UPDATE|DELETE\\s+FROM)\\s+"Payout"`);
    expect(payouts.test('tx.payout.create({')).toBe(true);
    expect(payouts.test('UPDATE "Payout" SET')).toBe(true);
    expect(payouts.test('tx.payout.findMany({')).toBe(false);
    expect(payouts.test('UPDATE "PayoutNumber" SET')).toBe(false);
    const writers = matching(payouts);
    expect(writers.length).toBeGreaterThan(0);
    expect(writers.filter((path) => !path.startsWith('payments/'))).toEqual([]);
  });

  it('only payments writes OwnerEntry, and only to add a row (story 08-16)', () => {
    const owner = new RegExp(`\\.ownerEntry\\s*\\.\\s*(?:${WRITE})\\s*\\(|(?:INSERT\\s+INTO|UPDATE|DELETE\\s+FROM)\\s+"OwnerEntry"`);
    expect(owner.test('tx.ownerEntry.create({')).toBe(true);
    expect(owner.test('tx.ownerEntry.findMany({')).toBe(false);
    expect(matching(owner)).toEqual(['payments/owner-entries/owner-entries.service.ts']);
    const service = files.find(({ path }) => path === 'payments/owner-entries/owner-entries.service.ts')!.text;
    expect(new Set(service.match(/\.ownerEntry\s*\.\s*\w+/g)?.filter((call) => !/find|count|aggregate/.test(call)))).toEqual(new Set(['.ownerEntry.create']));
  });

  it('only normalise reads a raw ETAT', () => {
    expect(matching(RAW_CODE)).toEqual(['payments/provider/normalise.ts']);
  });

  it('only the provider configuration reads the token', () => {
    expect(matching(/env\.MMGATE_API_TOKEN|env\[['"]MMGATE_API_TOKEN/)).toEqual(['payments/provider/provider.config.ts']);
  });

  it('an order is paid only through the job’s settlement and the dev script, never from a route', () => {
    expect(matching(MARK_PAID)).toEqual(['orders/scripts/mark-paid.ts', 'payments/payment-settlement.service.ts']);
  });
});
