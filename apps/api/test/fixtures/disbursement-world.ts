import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { type Mock, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { ErrorReporter } from '../../src/common/reporting/error-reporter.js';
import {
  type DisbursementHook,
  DisbursementHooks,
  DisbursementJob,
  type DisbursementOutcome,
  Disbursements,
  MmgateProvider,
  MONEY_OUT_CONFIG,
  type MoneyOutConfig,
  PAYMENT_PROVIDER,
  type PaymentProvider,
  ProviderUnreachable,
  type QueueRequest,
} from '../../src/payments/public/index.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

/*
 * The money going out (story 08-14) as its e2e files drive it: the app with a hook that records what
 * it is told, the simulated provider (or MMGate's bodies read by the real adapter over a fake
 * network), and the job run at a time of the test's choosing.
 */

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
type Kind = QueueRequest['kind'];

/** The origin's hook of 08-06 and 08-07, recording; `settled` writes a row of its own, to see it undone. */
export function recordingHooks() {
  const hooks = {
    /** What `settled` was told, its transaction committed or not. */
    told: [] as DisbursementOutcome[],
    asked: [] as string[],
    allow: (_id: string) => true,
    maySendThrows: false,
    settledThrows: false,
    missing: new Set<Kind>(),
    /** Run inside `maySend`, its transaction open (a race). */
    during: async () => {},
    reset() {
      hooks.told = [];
      hooks.asked = [];
      hooks.allow = () => true;
      hooks.maySendThrows = false;
      hooks.settledThrows = false;
      hooks.missing = new Set();
      hooks.during = async () => {};
    },
    register() {},
    get: (kind: Kind): DisbursementHook | undefined => (hooks.missing.has(kind) ? undefined : hook),
    kinds: (): Kind[] => (['SHOP', 'REFUND'] as const).filter((kind) => !hooks.missing.has(kind)),
  };
  const hook: DisbursementHook = {
    async maySend(_tx, { id }) {
      hooks.asked.push(id);
      await hooks.during();
      if (hooks.maySendThrows) throw new Error('maySend is broken');
      return hooks.allow(id);
    },
    async settled(tx, outcome) {
      hooks.told.push(outcome);
      await tx.auditEntry.create({ data: { actorId: randomUUID(), action: 'TEST_SETTLED', subjectType: 'DisbursementE2E', subjectId: outcome.id, after: { outcome: outcome.outcome } } });
      if (hooks.settledThrows) throw new Error('settled is broken');
    },
  };
  return hooks;
}

export type Body = Record<string, unknown> | 'unreachable';
/** MMGate inserted it: the simulated provider reads this IDOPER's script at each status read. */
export const inserted = (script: 'pays' | 'refused' | 'ignored', ETAT = 300): Body => ({ ETAT, IDOPER: `SIM-${script}-` });

export function disbursementWorld() {
  const captured: Mock<(error: unknown, context: { errorCode?: string }) => void> = vi.fn();
  const hooks = recordingHooks();
  /** Whether what was captured has left (Sentry's flush): true unless a test says it is down. */
  const flushed: Mock<(timeoutMs: number) => Promise<boolean>> = vi.fn(async () => true);
  let script: Body[] = [];
  let offset = 0;
  let numbers = 0;

  const world = {
    captured,
    flushed,
    hooks,
    app: undefined as unknown as INestApplication,
    prisma: undefined as unknown as PrismaService,
    doors: undefined as unknown as Disbursements,
    job: undefined as unknown as DisbursementJob,
    provider: undefined as unknown as PaymentProvider,
    money: undefined as unknown as MoneyOutConfig,
    /** Every call to `disburse` since the test began. */
    sent: undefined as unknown as Mock<PaymentProvider['disburse']>,

    start: async () => {
      const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(ErrorReporter)
        .useValue({ capture: captured, flush: flushed })
        .overrideProvider(DisbursementHooks)
        .useValue(hooks)
        .compile();
      world.app = configureApp(moduleRef.createNestApplication());
      await world.app.init();
      world.prisma = world.app.get(PrismaService);
      world.doors = world.app.get(Disbursements);
      world.job = world.app.get(DisbursementJob);
      world.provider = world.app.get<PaymentProvider>(PAYMENT_PROVIDER);
      world.money = world.app.get<MoneyOutConfig>(MONEY_OUT_CONFIG);
    },

    /** No disbursement left, the gate open, the switch as tests have it. These tables are these files' own. */
    clear: async () => {
      const { prisma } = world;
      await prisma.providerOperation.deleteMany({ where: { kind: 'DISBURSE' } });
      // A retry before the row it retries.
      while ((await prisma.disbursement.deleteMany({ where: { retry: { is: null } } })).count > 0);
      await prisma.moneyOutGate.updateMany({ data: { stoppedAt: null, stopCode: null, alertedAt: null } });
      await prisma.auditEntry.deleteMany({ where: { subjectType: { in: ['MoneyOutGate', 'DisbursementE2E'] } } });
    },

    reset: async () => {
      vi.restoreAllMocks();
      captured.mockReset();
      flushed.mockReset();
      flushed.mockImplementation(async () => true);
      hooks.reset();
      script = [];
      offset = 0;
      world.money.enabled = true;
      world.money.dailyMaxXaf = 1_000_000;
      await world.clear();
      world.sent = spyDisburse();
    },

    /** A new MTN number ending in `digit`, which picks the simulated provider's script. */
    number: (digit: number) => {
      numbers += 1;
      return `67173${String(numbers).padStart(3, '0')}${digit}`;
    },

    /** MMGate's bodies for the next calls, one each; then the simulated provider's. */
    answers: (...bodies: Body[]) => {
      script.push(...bodies);
    },

    queue: (msisdn: string, amountXaf = 14_000, more: Partial<QueueRequest> = {}) => {
      const request: QueueRequest = { kind: 'SHOP', originId: randomUUID(), operator: 'MTN', msisdn, amountXaf, ...more };
      return world.prisma.$transaction((tx) => world.doors.queue(tx, request));
    },

    /** The database's time plus what the test has let pass. */
    clock: (time: Date) => new Date(time.getTime() + offset),
    /** One run of the job, `ms` later than the last one. */
    tick: async (ms = 0) => {
      offset += ms;
      await world.job.tick(world.clock);
    },
    /** Runs the job every 6 s until the disbursement waits for nothing of the job's. */
    drive: async (id: string, runs = 25) => {
      for (let run = 0; run < runs; run++) {
        await world.tick(run === 0 ? 0 : 6_000);
        const { status } = await world.row(id);
        if (status === 'SUCCEEDED' || status === 'FAILED' || status === 'HELD' || status === 'UNKNOWN') return status;
      }
      return (await world.row(id)).status;
    },

    row: (id: string) => world.prisma.disbursement.findUniqueOrThrow({ where: { id } }),
    operations: (disbursementId: string) => world.prisma.providerOperation.findMany({ where: { disbursementId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
    paid: async (disbursementId: string) => {
      return (await world.operations(disbursementId)).reduce((sum, { state, amountXaf }) => (state === 'SUCCEEDED' ? sum + (amountXaf ?? 0) : sum), 0);
    },
    gate: () => world.doors.gate(),
    /** The owner restarts the stop shown to them now. */
    restart: async (actorId: string, reason: string) => world.doors.restart(actorId, reason, (await world.doors.gate()).stopId),
    reports: (errorCode: string) => captured.mock.calls.filter(([, context]) => context.errorCode === errorCode),
    journal: (action: string) => world.prisma.auditEntry.findMany({ where: { subjectType: 'MoneyOutGate', action } }),
    amounts: () => world.sent.mock.calls.map(([request]) => request.amountXaf),
  };

  function spyDisburse(): Mock<PaymentProvider['disburse']> {
    const simulated = world.provider.disburse.bind(world.provider);
    return vi.spyOn(world.provider, 'disburse').mockImplementation(async (request) => {
      const next = script.shift();
      if (next === undefined) return simulated(request);
      if (next === 'unreachable') throw new ProviderUnreachable('timeout');
      const answer = { MONT: request.amountXaf, ...next, ...(next.IDOPER ? { IDOPER: `${typeof next.IDOPER === 'string' ? next.IDOPER : ''}${request.partnerRef}` } : {}) };
      return new MmgateProvider('fake-partner-token', 'https://mmgate.example', async () => ({ text: async () => JSON.stringify(answer) })).disburse(request);
    });
  }

  return world;
}
