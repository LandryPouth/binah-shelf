import { devScriptRefusal } from '../../common/dev-script-guard.js';
import { pathToFileURL } from 'node:url';
import type { MarkPaidResult } from '../mark-paid.js';

/** The slice of the database and of `OrderPayments` the script uses, so its refusals are unit-testable. */
export interface MarkPaidApi {
  orderIdOf(ref: string): Promise<string | null>;
  markPaid(orderId: string): Promise<MarkPaidResult>;
  /** Waits for the shop owner's new-order email to be handed over (story 14-05), before the database closes. */
  settled(): Promise<void>;
}

const USAGE = 'Usage: order:mark-paid -- <BNH-DDMM-NNNN>';
const REF = /^BNH-\d{4}-\d{4}$/;

/**
 * `pnpm --filter api run order:mark-paid -- <ref>` (story 07-06): the only way an order becomes paid
 * before epic 08's payment, through `orders/public`'s `markPaid`, so a shop's « Vos colis » can be
 * seen in the browser. Development only: refused under `NODE_ENV=production`, or with a `DATABASE_URL` that is not local (`devScriptRefusal`), before anything is
 * read (rule A4: in production only the payment provider confirms a payment). `api` is a factory,
 * called once the call is valid. Exit 0 when paid, 1 when refused or not paid, 2 on a bad call.
 */
export async function main(
  argv: string[],
  env: NodeJS.ProcessEnv,
  api: () => MarkPaidApi,
  log: (line: string) => void = (line) => process.stdout.write(`${line}\n`),
): Promise<number> {
  const refusal = devScriptRefusal('order:mark-paid', env);
  if (refusal) return (log(refusal), 1);
  const args = argv.filter((arg) => arg !== '--');
  const ref = args[0]?.toUpperCase();
  if (args.length !== 1 || !ref || !REF.test(ref)) return (log(USAGE), 2);
  const db = api();
  const orderId = await db.orderIdOf(ref);
  if (!orderId) return (log(`Not paid: no order ${ref}.`), 1);
  const result = await db.markPaid(orderId);
  await db.settled();
  if (!result.ok) return (log(`Not paid: ${result.reason}. Nothing changed.`), 1);
  log(`Order ${result.ref} is ${result.status}, paid at ${result.paidAt?.toISOString() ?? '?'}; the shop answers by ${result.acceptBy?.toISOString() ?? '?'}.`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { PrismaService } = await import('../../prisma/prisma.service.js');
  const { StockHolds } = await import('../../inventory/public/index.js');
  const { OrderPayments } = await import('../mark-paid.js');
  const { createMailSender } = await import('../../common/mail/mail.module.js');
  let prisma: InstanceType<typeof PrismaService> | undefined;
  try {
    process.exitCode = await main(process.argv.slice(2), process.env, () => {
      const db = (prisma = new PrismaService());
      // The dev mail sink prints the shop owner's new-order email (story 14-05).
      const payments = new OrderPayments(db, new StockHolds(db), createMailSender());
      return {
        orderIdOf: async (ref) => (await db.order.findUnique({ where: { ref }, select: { id: true } }))?.id ?? null,
        markPaid: (orderId) => payments.markPaid(orderId),
        settled: () => payments.settled(),
      };
    });
  } finally {
    await prisma?.$disconnect();
  }
}
