import { pathToFileURL } from 'node:url';
import type { UserRole } from '../public/session-user.js';

/** The slice of the database client the script needs, so its refusal path is unit-testable. */
export interface UserTable {
  user: {
    findFirst(args: {
      where: { email: string; deletedAt: null };
      select: { id: true };
    }): Promise<{ id: string } | null>;
    update(args: {
      where: { id: string };
      data: { role: UserRole };
    }): Promise<unknown>;
  };
}

export type GrantResult =
  | { ok: true; userId: string }
  | { ok: false; reason: 'unknown-email' };

/**
 * Sets `role` on the existing account of `email` (stored lowercase). An unknown or
 * deleted account changes nothing. There is no HTTP endpoint for this: granting a role
 * is an operator action (story 02-03).
 */
export async function grantRole(
  db: UserTable,
  email: string,
  role: UserRole,
): Promise<GrantResult> {
  const user = await db.user.findFirst({
    where: { email: email.trim().toLowerCase(), deletedAt: null },
    select: { id: true },
  });
  if (!user) return { ok: false, reason: 'unknown-email' };
  await db.user.update({ where: { id: user.id }, data: { role } });
  return { ok: true, userId: user.id };
}

const GRANTABLE: Record<string, UserRole> = {
  admin: 'ADMIN',
  seller: 'SELLER',
  reader: 'READER',
};

/**
 * `grant-role <admin|seller|reader> <email>`, as `pnpm run admin:grant <email>` and
 * `seller:grant`. Logs the account id, never the email. Exit 0 on success, 1 on an
 * unknown email, 2 on a bad call.
 */
export async function main(
  argv: string[],
  db: UserTable,
  log: (line: string) => void = (line) => process.stdout.write(`${line}\n`),
): Promise<number> {
  const [kind, email] = argv;
  const role = kind ? GRANTABLE[kind] : undefined;
  if (!role || !email || argv.length !== 2) {
    log('Usage: grant-role <admin|seller|reader> <email>');
    return 2;
  }
  const result = await grantRole(db, email, role);
  if (!result.ok) {
    log('No account with this email: nothing changed.');
    return 1;
  }
  log(`Role ${role} granted to account ${result.userId}.`);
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
