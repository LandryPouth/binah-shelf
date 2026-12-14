import { pathToFileURL } from 'node:url';

/** The slice of the database client the script needs, so its paths are unit-testable. */
export interface SecondFactorTables {
  user: {
    findFirst(args: { where: { email: string; deletedAt: null }; select: { id: true; createdAt: true; role: true } }): Promise<ResetAccount | null>;
  };
  $transaction<T>(run: (tx: SecondFactorWrites) => Promise<T>): Promise<T>;
}

export interface SecondFactorWrites {
  secondFactor: { deleteMany(args: { where: { userId: string } }): Promise<{ count: number }> };
  recoveryCode: { deleteMany(args: { where: { userId: string } }): Promise<{ count: number }> };
  session: {
    updateMany(args: { where: { userId: string; secondFactorAt: { not: null } }; data: { secondFactorAt: null } }): Promise<{ count: number }>;
  };
  auditEntry: {
    create(args: {
      data: { actorId: string; action: 'SECOND_FACTOR_RESET'; subjectType: 'User'; subjectId: string; reason: string; after: { sessionsEnded: number; recoveryCodesRemoved: number } };
    }): Promise<unknown>;
  };
}

/** What the operator sees about the account. Never the email. */
export interface ResetAccount {
  id: string;
  createdAt: Date;
  role: string;
}

export type ResetResult =
  | { ok: true; account: ResetAccount; hadFactor: boolean; sessionsEnded: number; recoveryCodesRemoved: number }
  | { ok: false; reason: 'unknown-email' };

/** The platform itself (`SYSTEM_ACTOR_ID` of `audit`): the operator on the server is no account. */
const SYSTEM_ACTOR_ID = '00000000-0000-0000-0000-000000000000';

/**
 * Removes the authenticator app and the recovery codes of the account of `email`, and ends the
 * second factor of every one of its sessions, in one transaction with its `SECOND_FACTOR_RESET`
 * journal line (story 10-07). The owner runs it on the server after losing the phone and the
 * codes; the next visit to `/admin` enrols again. There is no HTTP route for this.
 */
export async function resetSecondFactor(db: SecondFactorTables, email: string): Promise<ResetResult> {
  const account = await db.user.findFirst({
    where: { email: email.trim().toLowerCase(), deletedAt: null },
    select: { id: true, createdAt: true, role: true },
  });
  if (!account) return { ok: false, reason: 'unknown-email' };
  return db.$transaction(async (tx) => {
    const factor = await tx.secondFactor.deleteMany({ where: { userId: account.id } });
    const codes = await tx.recoveryCode.deleteMany({ where: { userId: account.id } });
    const sessions = await tx.session.updateMany({ where: { userId: account.id, secondFactorAt: { not: null } }, data: { secondFactorAt: null } });
    await tx.auditEntry.create({
      data: {
        actorId: SYSTEM_ACTOR_ID,
        action: 'SECOND_FACTOR_RESET',
        subjectType: 'User',
        subjectId: account.id,
        reason: 'reset-second-factor (server script)',
        after: { sessionsEnded: sessions.count, recoveryCodesRemoved: codes.count },
      },
    });
    return { ok: true, account, hadFactor: factor.count > 0, sessionsEnded: sessions.count, recoveryCodesRemoved: codes.count };
  });
}

/**
 * `reset-second-factor <email>`, as `pnpm run admin:reset-second-factor <email>`. Logs the account
 * id, creation date and what was removed, never the email. Exit 0 on success, 1 on an unknown
 * email, 2 on a bad call. `db` may be a factory, called only once the call is valid.
 */
export async function main(
  argv: string[],
  db: SecondFactorTables | (() => SecondFactorTables),
  log: (line: string) => void = (line) => process.stdout.write(`${line}\n`),
): Promise<number> {
  const [email] = argv;
  if (!email || argv.length !== 1 || email.startsWith('-')) {
    log('Usage: reset-second-factor <email>');
    return 2;
  }
  const result = await resetSecondFactor(typeof db === 'function' ? db() : db, email);
  if (!result.ok) {
    log('No account with this email: nothing changed.');
    return 1;
  }
  const { account } = result;
  log(
    `Second factor reset for account ${account.id} (${account.role}), created ${account.createdAt.toISOString()}: ` +
      `${result.hadFactor ? 'authenticator removed' : 'no authenticator was set'}, ${result.recoveryCodesRemoved} recovery codes removed, ` +
      `${result.sessionsEnded} sessions asked for the code again. Recorded in the journal.`,
  );
  log('Next visit to /admin: scan the new QR code and store the new recovery codes offline.');
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { PrismaService } = await import('../../prisma/prisma.service.js');
  let prisma: InstanceType<typeof PrismaService> | undefined;
  try {
    process.exitCode = await main(process.argv.slice(2), () => (prisma = new PrismaService()) as unknown as SecondFactorTables);
  } finally {
    await prisma?.$disconnect();
  }
}
