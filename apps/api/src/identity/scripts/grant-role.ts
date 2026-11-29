import { pathToFileURL } from 'node:url';
import type { UserRole } from '../public/session-user.js';

/** The slice of the database client the script needs, so its refusal path is unit-testable. */
export interface UserTable {
  user: {
    findFirst(args: {
      where: { email: string; deletedAt: null };
      select: { id: true; createdAt: true; emailVerifiedAt: true };
    }): Promise<AccountFacts | null>;
    update(args: {
      where: { id: string };
      data: { role: UserRole };
    }): Promise<unknown>;
  };
}

/** What the operator sees about the account, so a look-alike sign-up stands out. Never the email. */
export interface AccountFacts {
  id: string;
  createdAt: Date;
  emailVerifiedAt: Date | null;
}

export type GrantResult =
  | { ok: true; account: AccountFacts }
  | { ok: false; reason: 'unknown-email' }
  | { ok: false; reason: 'unverified-email'; account: AccountFacts };

/**
 * Sets `role` on the existing account of `email` (stored lowercase). An unknown or
 * deleted account changes nothing. There is no HTTP endpoint for this: granting a role
 * is an operator action (story 02-03).
 *
 * ADMIN needs a proven email: anyone can sign up first with the operator's address,
 * and a grant matched on the email alone would hand them the desk. Until email
 * confirmation ships (story 02-04), `allowUnverified` is the operator's explicit
 * override, after checking the printed creation date.
 */
export async function grantRole(
  db: UserTable,
  email: string,
  role: UserRole,
  { allowUnverified = false }: { allowUnverified?: boolean } = {},
): Promise<GrantResult> {
  const account = await db.user.findFirst({
    where: { email: email.trim().toLowerCase(), deletedAt: null },
    select: { id: true, createdAt: true, emailVerifiedAt: true },
  });
  if (!account) return { ok: false, reason: 'unknown-email' };
  if (role === 'ADMIN' && !account.emailVerifiedAt && !allowUnverified)
    return { ok: false, reason: 'unverified-email', account };
  await db.user.update({ where: { id: account.id }, data: { role } });
  return { ok: true, account };
}

function accountLine(account: AccountFacts): string {
  const verified = account.emailVerifiedAt
    ? `email verified ${account.emailVerifiedAt.toISOString()}`
    : 'email NOT verified';
  return `account ${account.id}, created ${account.createdAt.toISOString()}, ${verified}`;
}

const GRANTABLE: Record<string, UserRole> = {
  admin: 'ADMIN',
  seller: 'SELLER',
  reader: 'READER',
};

/**
 * `grant-role <admin|seller|reader> <email> [--unverified]`, as `pnpm run admin:grant
 * <email>` and `seller:grant`. Logs the account id, creation date and verified status,
 * never the email. Exit 0 on success, 1 on an unknown email or an unverified one for
 * ADMIN, 2 on a bad call.
 */
export async function main(
  argv: string[],
  db: UserTable,
  log: (line: string) => void = (line) => process.stdout.write(`${line}\n`),
): Promise<number> {
  const allowUnverified = argv.includes('--unverified');
  const positional = argv.filter((arg) => arg !== '--unverified');
  const [kind, email] = positional;
  const role = kind ? GRANTABLE[kind] : undefined;
  if (!role || !email || positional.length !== 2 || email.startsWith('-')) {
    log('Usage: grant-role <admin|seller|reader> <email> [--unverified]');
    return 2;
  }
  const result = await grantRole(db, email, role, { allowUnverified });
  if (!result.ok && result.reason === 'unknown-email') {
    log('No account with this email: nothing changed.');
    return 1;
  }
  if (!result.ok) {
    log(`Refused: ${accountLine(result.account)}. ADMIN needs a verified email.`);
    log('If you created this account yourself, check the date above, then add --unverified.');
    return 1;
  }
  log(`Role ${role} granted to ${accountLine(result.account)}.`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { PrismaService } = await import('../../prisma/prisma.service.js');
  const prisma = new PrismaService();
  try {
    process.exitCode = await main(process.argv.slice(2), prisma);
  } finally {
    await prisma.$disconnect();
  }
}
