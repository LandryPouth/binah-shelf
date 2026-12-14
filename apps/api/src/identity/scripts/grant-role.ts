import { pathToFileURL } from 'node:url';
import { ROLE_RANK as RANK } from '../public/role-grants.js';
import type { UserRole } from '../public/session-user.js';

/** The slice of the database client the script needs, so its refusal path is unit-testable. */
export interface UserTable {
  user: {
    findFirst(args: {
      where: { email: string; deletedAt: null };
      select: { id: true; createdAt: true; emailVerifiedAt: true; role: true };
    }): Promise<AccountFacts | null>;
  };
  /** The role and the end of the second factor are written together (story 10-07, review 5). */
  $transaction<T>(run: (tx: RoleWrites) => Promise<T>): Promise<T>;
}

/** The writes of a grant, inside its transaction. */
export interface RoleWrites {
  user: {
    update(args: { where: { id: string }; data: { role: UserRole } }): Promise<unknown>;
  };
  session: {
    updateMany(args: { where: { userId: string; secondFactorAt: { not: null } }; data: { secondFactorAt: null } }): Promise<unknown>;
  };
}

/** What the operator sees about the account, so a look-alike sign-up stands out. Never the email. */
export interface AccountFacts {
  id: string;
  createdAt: Date;
  emailVerifiedAt: Date | null;
  /** The role before this grant. */
  role: UserRole;
}

export type GrantResult =
  | { ok: true; account: AccountFacts }
  | { ok: false; reason: 'unknown-email' }
  | { ok: false; reason: 'unverified-email'; account: AccountFacts }
  | { ok: false; reason: 'downgrade'; account: AccountFacts };

/**
 * Sets `role` on the existing account of `email` (stored lowercase). An unknown or
 * deleted account changes nothing. There is no HTTP endpoint for this: granting a role
 * is an operator action (story 02-03).
 *
 * ADMIN needs a proven email: anyone can sign up first with the operator's address,
 * and a grant matched on the email alone would hand them the desk. The owner confirms
 * it with the link sent at sign-up (story 02-04); there is no override, and
 * `@Roles('ADMIN')` refuses an unconfirmed admin anyway.
 *
 * A grant that lowers the account's role (`seller:grant` on an admin) is refused
 * unless `allowDowngrade`: a typo must not silently take the desk away from an admin.
 */
export async function grantRole(
  db: UserTable,
  email: string,
  role: UserRole,
  { allowDowngrade = false }: { allowDowngrade?: boolean } = {},
): Promise<GrantResult> {
  const account = await db.user.findFirst({
    where: { email: email.trim().toLowerCase(), deletedAt: null },
    select: { id: true, createdAt: true, emailVerifiedAt: true, role: true },
  });
  if (!account) return { ok: false, reason: 'unknown-email' };
  if (role === 'ADMIN' && !account.emailVerifiedAt)
    return { ok: false, reason: 'unverified-email', account };
  if (RANK[role] < RANK[account.role] && !allowDowngrade)
    return { ok: false, reason: 'downgrade', account };
  // A role that changes ends the admin's second factor on every session (story 10-07, review 4):
  // a demotion then a promotion within 12 hours asks the code again. One transaction (review 5):
  // a crash between the two writes never leaves a promoted account with an old second factor.
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: account.id }, data: { role } });
    if (role !== account.role)
      await tx.session.updateMany({ where: { userId: account.id, secondFactorAt: { not: null } }, data: { secondFactorAt: null } });
  });
  return { ok: true, account };
}

/** Who the account is, never its email: id, creation date, email status (and its current role on a refusal). */
function accountLine(account: AccountFacts, withRole = true): string {
  const verified = account.emailVerifiedAt
    ? `email verified ${account.emailVerifiedAt.toISOString()}`
    : 'email NOT verified';
  const base = `account ${account.id}, created ${account.createdAt.toISOString()}, ${verified}`;
  return withRole ? `${base}, current role ${account.role}` : base;
}

/** A Map, not an object literal: `constructor` or `__proto__` must not pass as a role. */
const GRANTABLE: ReadonlyMap<string, UserRole> = new Map([
  ['admin', 'ADMIN'],
  ['seller', 'SELLER'],
  ['reader', 'READER'],
]);

/**
 * `grant-role <admin|seller|reader> <email> [--allow-downgrade]`, as
 * `pnpm run admin:grant <email>` and `seller:grant`. Logs the account id, creation
 * date, verified status and role (previous → new), never the email. Exit 0 on
 * success, 1 on an unknown email, an unverified one for ADMIN or a refused
 * downgrade, 2 on a bad call. `db` may be a factory, called only once the call is
 * valid: a bad call prints the usage without needing `DATABASE_URL`.
 */
export async function main(
  argv: string[],
  db: UserTable | (() => UserTable),
  log: (line: string) => void = (line) => process.stdout.write(`${line}\n`),
): Promise<number> {
  const allowDowngrade = argv.includes('--allow-downgrade');
  const positional = argv.filter((arg) => arg !== '--allow-downgrade');
  const [kind, email] = positional;
  const role = kind ? GRANTABLE.get(kind) : undefined;
  if (!role || !email || positional.length !== 2 || email.startsWith('-')) {
    log(
      'Usage: grant-role <admin|seller|reader> <email> [--allow-downgrade]',
    );
    return 2;
  }
  const table = typeof db === 'function' ? db() : db;
  const result = await grantRole(table, email, role, { allowDowngrade });
  if (!result.ok && result.reason === 'unknown-email') {
    log('No account with this email: nothing changed.');
    return 1;
  }
  if (!result.ok && result.reason === 'downgrade') {
    log(
      `Refused: ${accountLine(result.account)}. ${result.account.role} → ${role} lowers the role.`,
    );
    log('If this is intended, add --allow-downgrade.');
    return 1;
  }
  if (!result.ok) {
    log(
      `Refused: ${accountLine(result.account)}. ADMIN needs a verified email.`,
    );
    log(
      'The account owner confirms the address with the link sent at sign-up (or « Renvoyer le lien »), then run this again.',
    );
    return 1;
  }
  log(
    `Role ${result.account.role} → ${role} granted to ${accountLine(result.account, false)}.`,
  );
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { PrismaService } = await import('../../prisma/prisma.service.js');
  // Built only once the arguments are valid (see `main`).
  let prisma: InstanceType<typeof PrismaService> | undefined;
  try {
    process.exitCode = await main(
      process.argv.slice(2),
      () => (prisma = new PrismaService()) as unknown as UserTable,
    );
  } finally {
    await prisma?.$disconnect();
  }
}
