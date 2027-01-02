import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/public/index.js';
import { ApiError } from '../../common/errors/api-error.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { shopContacts } from '../../shops/public/index.js';
import { databaseNow } from '../database-clock.js';
import { MONEY_OUT_GATE_ID } from '../disbursements/disbursement-book.js';
import { nextPiece, paidOf } from '../disbursements/disbursement-rule.js';
import { DisbursementRefused, Disbursements, type RefusalCode } from '../disbursements/disbursements.service.js';
import { MONEY_OUT_CONFIG, type MoneyOutConfig } from '../disbursements/money-out.config.js';
import { maskedNumber, payableNumberNow } from '../payout-number.js';
import { DESK_PAGE, type DeskPayoutDto, type DeskPayoutListDto, type MoneyOutDto, type PayoutAction, type PayoutListState } from './payout-desk.dto.js';
import { numberRefused } from './payout-rule.js';

export const PAYOUT_RETRIED = 'PAYOUT_RETRIED';
export const PAYOUT_CANCELLED = 'PAYOUT_CANCELLED';
export const PAYOUT_NUMBER_CLEARED = 'PAYOUT_NUMBER_CLEARED';

const DAY_MS = 24 * 3_600_000;

const notHeld = () => new ApiError(HttpStatus.CONFLICT, 'PAYOUT_NOT_HELD', 'Ce versement n’est plus en attente.');
const notFound = () => new ApiError(HttpStatus.NOT_FOUND, 'PAYOUT_NOT_FOUND', 'Ce versement n’existe pas.');

/** What 08-14's doors refuse, as the desk answers it. Any other refusal is a 500, reported. */
const REFUSALS: Partial<Record<RefusalCode, () => ApiError>> = {
  NOT_HELD: notHeld,
  NOT_CANCELLABLE: () => new ApiError(HttpStatus.CONFLICT, 'PAYOUT_NOT_CANCELLABLE', 'Ce versement ne peut plus être annulé.'),
  STOP_CHANGED: () => new ApiError(HttpStatus.CONFLICT, 'STOP_CHANGED', 'Une nouvelle alerte est arrivée depuis.'),
};

async function through<T>(door: () => Promise<T>): Promise<T> {
  try {
    return await door();
  } catch (error) {
    const refusal = error instanceof DisbursementRefused ? REFUSALS[error.code] : undefined;
    throw refusal ? refusal() : error;
  }
}

/**
 * Whether the shop may be paid now on a payout's own number: the sender's rule (`payableNumberNow`),
 * the same row and the same digits. « Relancer » is offered and done by this one.
 */
async function payableOn(db: Pick<Prisma.TransactionClient, '$queryRaw'>, { storeId, payoutNumberId, disbursement }: { storeId: string; payoutNumberId: string; disbursement: { msisdn: string } }): Promise<boolean> {
  const payable = await payableNumberNow(db, storeId);
  return payable?.payoutNumberId === payoutNumberId && payable.msisdn === disbursement.msisdn;
}

/** A row of the list, with what says whether it may be resumed, cancelled, and its parts. */
const ROW = {
  id: true,
  storeId: true,
  day: true,
  amountXaf: true,
  status: true,
  reason: true,
  createdAt: true,
  payoutNumberId: true,
  payoutNumber: { select: { msisdn: true } },
  disbursement: { select: { status: true, msisdn: true, operations: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { amountXaf: true, state: true, createdAt: true } } } },
} satisfies Prisma.PayoutSelect;
type Row = Prisma.PayoutGetPayload<{ select: typeof ROW }>;

/**
 * « Le bureau des versements » (story 08-19): what the owner sees of the money going out, and what
 * they may do about it. Money moves only through 08-14's doors, never from an amount or a number
 * typed here: this service queues nothing. Each action is one transaction, **the disbursement's door
 * first**, then the payout's row (ORDER.md), journaled with the reason in it; `restart` is 08-14's
 * own transaction. A route's `ADMIN` guard is the controller's.
 */
@Injectable()
export class PayoutDesk {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly doors: Disbursements,
    @Inject(MONEY_OUT_CONFIG) private readonly money: MoneyOutConfig,
  ) {}

  /** Whether money leaves, why not, and what waits. */
  async moneyOut(): Promise<MoneyOutDto> {
    const gate = await this.doors.gate();
    // Read after the gate: a stop that commits in between is named here but not covered by `stopId`, so
    // a restart from this answer is refused and the page reads again.
    const laterStop = await this.laterStop(gate.stopCode);
    const waiting = await this.prisma.disbursement.findMany({
      where: { status: 'QUEUED' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { amountXaf: true, pieceMaxXaf: true, operations: { select: { state: true, amountXaf: true } } },
    });
    const queued = waiting.map(({ amountXaf, pieceMaxXaf, operations }) => {
      const done = operations.map((operation) => ({ state: operation.state, amountXaf: operation.amountXaf ?? 0 }));
      const unpaidXaf = amountXaf - paidOf(done);
      const pieceXaf = nextPiece(
        unpaidXaf,
        pieceMaxXaf,
        done.map((operation) => operation.amountXaf),
        done.filter((operation) => operation.state === 'SUCCEEDED').length,
      );
      return { unpaidXaf, pieceXaf };
    });
    const roomAt = gate.stopCode === 'DAILY_LIMIT' ? await this.roomAt(queued.map(({ pieceXaf }) => pieceXaf)) : null;
    return {
      enabled: this.money.enabled,
      stopped: gate.stopped,
      stopCode: gate.stopCode,
      stopId: gate.stopId,
      stoppedAt: gate.stoppedAt?.toISOString() ?? null,
      laterStop,
      roomAt: roomAt?.toISOString() ?? null,
      queued: { count: queued.length, amountXaf: queued.reduce((sum, { unpaidXaf }) => sum + unpaidXaf, 0) },
      dailyMaxXaf: this.money.dailyMaxXaf,
    };
  }

  /**
   * `RESTORE` is never replaced by a later cause (08-14), and it takes the place of the one found
   * there: the restore's warning stays on screen, and the latest other cause journaled since the last
   * restart is said beside it. No date is compared: the restore's step keeps an older `stoppedAt`.
   */
  private async laterStop(stopCode: string | null): Promise<MoneyOutDto['laterStop']> {
    if (stopCode !== 'RESTORE') return null;
    const lines = await this.audit.history('MoneyOutGate', [MONEY_OUT_GATE_ID], ['MONEY_OUT_STOPPED', 'MONEY_OUT_RESTARTED']);
    const later = lines
      .slice(lines.map(({ action }) => action).lastIndexOf('MONEY_OUT_RESTARTED') + 1)
      .map(({ createdAt, after }) => ({ at: createdAt, code: (after as { cause?: string } | null)?.cause }))
      .filter(({ code }) => code !== undefined && code !== 'RESTORE')
      .at(-1);
    return later ? { code: later.code!, at: later.at.toISOString() } : null;
  }

  /**
   * From when the first transfer that waits fits in 08-14's 24 h (the job's own sum); null when it
   * fits now. One whose next part is above the limit alone is held by the job, not waited for.
   */
  private async roomAt(pieces: (number | null)[]): Promise<Date | null> {
    const pieceXaf = pieces.find((piece): piece is number => piece !== null && piece <= this.money.dailyMaxXaf);
    return pieceXaf === undefined ? null : this.fitsFrom(pieceXaf);
  }

  /** From when `xaf` fits in the 24 h, as the calls made leave them; null when it does now, or never can. */
  private async fitsFrom(xaf: number): Promise<Date | null> {
    const limitXaf = this.money.dailyMaxXaf;
    if (xaf > limitXaf) return null;
    const now = await databaseNow(this.prisma);
    const sent = await this.prisma.providerOperation.findMany({
      where: { kind: 'DISBURSE', state: { not: 'CANCELLED' }, createdAt: { gt: new Date(now.getTime() - DAY_MS) } },
      orderBy: { createdAt: 'asc' },
      select: { amountXaf: true, createdAt: true },
    });
    let usedXaf = sent.reduce((sum, { amountXaf }) => sum + (amountXaf ?? 0), 0);
    let roomAt: Date | null = null;
    for (const { amountXaf, createdAt } of sent) {
      if (usedXaf + xaf <= limitXaf) break;
      usedXaf -= amountXaf ?? 0;
      roomAt = new Date(createdAt.getTime() + DAY_MS);
    }
    return roomAt;
  }

  /** Lets money leave again: the stop shown to the owner, no other. False at 08-14's door (already open) is not an error. */
  async restart(actorId: string, reason: string, stopId: string | null): Promise<MoneyOutDto> {
    await through(() => this.doors.restart(actorId, reason, stopId));
    return this.moneyOut();
  }

  async list(state: PayoutListState, before?: { createdAt: Date; id: string }): Promise<Omit<DeskPayoutListDto, 'nextCursor'> & { next: { createdAt: Date; id: string } | null }> {
    const blocking = await this.blockingRefusals();
    const attention: Prisma.PayoutWhereInput = { OR: [{ status: { in: ['HELD', 'UNKNOWN'] } }, { id: { in: [...blocking] } }] };
    const older: Prisma.PayoutWhereInput = before ? { OR: [{ createdAt: { lt: before.createdAt } }, { createdAt: before.createdAt, id: { lt: before.id } }] } : {};
    const [found, attentionCount] = await Promise.all([
      this.prisma.payout.findMany({ where: { AND: [state === 'attention' ? attention : {}, older] }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: DESK_PAGE + 1, select: ROW }),
      this.prisma.payout.count({ where: attention }),
    ]);
    const rows = found.slice(0, DESK_PAGE);
    const last = found.length > DESK_PAGE ? rows.at(-1)! : null;
    return { items: await this.present(rows, blocking), attentionCount, next: last && { createdAt: last.createdAt, id: last.id } };
  }

  /**
   * « Relancer »: a held payout goes again, the same disbursement and number, when the shop may be paid
   * on it now and what is left fits in the 24 h. Above the whole limit it could not leave: the job
   * would hold it again or, sent in parts, stop at a later one. Without room, the job stops every
   * send, refunds too.
   */
  async resume(adminId: string, payoutId: string, reason: string): Promise<DeskPayoutDto> {
    return this.act(adminId, payoutId, async (tx, { disbursementId }) => {
      await through(() => this.doors.resume(tx, disbursementId));
      const payout = await this.locked(tx, payoutId);
      // Thrown, `resume` is rolled back with the rest.
      if (payout.status !== 'HELD' || payout.disbursementId !== disbursementId) throw notHeld();
      if (!(await payableOn(tx, payout)))
        throw new ApiError(HttpStatus.CONFLICT, 'PAYOUT_NOT_PAYABLE', 'Cette boutique ne peut pas être payée sur ce numéro.');
      const { amountXaf, operations } = payout.disbursement;
      const leftXaf = amountXaf - paidOf(operations.map((operation) => ({ state: operation.state, amountXaf: operation.amountXaf ?? 0 })));
      if (leftXaf > this.money.dailyMaxXaf)
        throw new ApiError(HttpStatus.CONFLICT, 'PAYOUT_ABOVE_DAILY_LIMIT', 'Ce qui reste à envoyer dépasse la limite de 24 h.');
      // Counted with this one, queued again above.
      if ((await this.doors.roomXaf(tx, await databaseNow(tx), this.money.dailyMaxXaf)) < 0)
        throw new ApiError(HttpStatus.CONFLICT, 'PAYOUT_NO_ROOM', 'La limite d’envoi en 24 h n’a pas assez de place.');
      await tx.payout.update({ where: { id: payoutId }, data: { status: 'QUEUED', reason: null } });
      await this.audit.record(tx, { actorId: adminId, action: PAYOUT_RETRIED, subjectType: 'Store', subjectId: payout.storeId, reason, after: { payoutId, amountXaf: payout.amountXaf } });
    });
  }

  /** « Annuler »: 08-14's `cancel`, whose hook writes the payout, the ledger and the shop's message. */
  async cancel(adminId: string, payoutId: string, reason: string): Promise<DeskPayoutDto> {
    return this.act(adminId, payoutId, async (tx, { disbursementId }) => {
      await through(() => this.doors.cancel(tx, disbursementId));
      const { storeId, amountXaf, paidXaf } = await this.locked(tx, payoutId);
      await this.audit.record(tx, { actorId: adminId, action: PAYOUT_CANCELLED, subjectType: 'Store', subjectId: storeId, reason, after: { payoutId, amountXaf, paidXaf } });
    });
  }

  /** « Le numéro est bon »: written once, on the shop's latest payout. It sends nothing: the next batch does. */
  async clearNumber(adminId: string, payoutId: string, reason: string): Promise<DeskPayoutDto> {
    return this.act(adminId, payoutId, async (tx) => {
      const payout = await this.locked(tx, payoutId);
      const later = await tx.payout.count({ where: { storeId: payout.storeId, day: { gt: payout.day } } });
      if (payout.status !== 'FAILED' || payout.reason !== 'BAD_NUMBER' || payout.numberClearedAt || later)
        throw new ApiError(HttpStatus.CONFLICT, 'PAYOUT_NUMBER_NOT_REFUSED', 'Il n’y a plus de numéro refusé à confirmer.');
      await tx.payout.update({ where: { id: payoutId }, data: { numberClearedAt: await databaseNow(tx) } });
      await this.audit.record(tx, { actorId: adminId, action: PAYOUT_NUMBER_CLEARED, subjectType: 'Store', subjectId: payout.storeId, reason, after: { payoutId, amountXaf: payout.amountXaf } });
    });
  }

  /**
   * One action of one payout, whole or not at all, journaled on its shop as the payout's other lines
   * (08-06): ids and amounts, never a number. Read without a lock first, so the disbursement's door is
   * the first lock taken; who owns the shop does not change under it.
   */
  private async act(adminId: string, payoutId: string, step: (tx: Prisma.TransactionClient, payout: { storeId: string; disbursementId: string }) => Promise<void>): Promise<DeskPayoutDto> {
    await this.prisma.$transaction(
      async (tx) => {
        const payout = await tx.payout.findUnique({ where: { id: payoutId }, select: { storeId: true, disbursementId: true } });
        if (!payout) throw notFound();
        const shop = (await shopContacts(tx, [payout.storeId])).get(payout.storeId);
        if (shop?.ownerId === adminId) throw new ApiError(HttpStatus.CONFLICT, 'OWN_SHOP', 'C’est votre boutique : un autre administrateur s’en occupe.');
        await step(tx, payout);
      },
      // Each read after a lock sees what committed while it waited.
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
    const row = await this.prisma.payout.findUniqueOrThrow({ where: { id: payoutId }, select: ROW });
    const [presented] = await this.present([row], await this.blockingRefusals());
    return presented!;
  }

  /** The payout's row, locked, then read: what committed meanwhile is seen. */
  private async locked(tx: Prisma.TransactionClient, payoutId: string) {
    await tx.$queryRaw`SELECT "id" FROM "Payout" WHERE "id" = ${payoutId}::uuid FOR UPDATE`;
    return tx.payout.findUniqueOrThrow({
      where: { id: payoutId },
      select: { storeId: true, disbursementId: true, status: true, reason: true, day: true, amountXaf: true, paidXaf: true, payoutNumberId: true, numberClearedAt: true, disbursement: { select: { msisdn: true, amountXaf: true, operations: { select: { state: true, amountXaf: true } } } } },
    });
  }

  /** The refused payouts that still hold their shop back: the batch's own rule (`numberRefused`), on the number paid now. */
  private async blockingRefusals(): Promise<Set<string>> {
    const latest = await this.prisma.$queryRaw<{ id: string; storeId: string; msisdn: string }[]>`
      SELECT p."id", p."storeId", n."msisdn" FROM "Payout" p JOIN "PayoutNumber" n ON n."id" = p."payoutNumberId"
      WHERE p."status" = 'FAILED' AND p."reason" = 'BAD_NUMBER' AND p."numberClearedAt" IS NULL
        AND NOT EXISTS (SELECT 1 FROM "Payout" l WHERE l."storeId" = p."storeId" AND l."day" > p."day")`;
    const blocking = await Promise.all(
      latest.map(async ({ id, storeId, msisdn }) => {
        const payable = await payableNumberNow(this.prisma, storeId);
        const refused = { status: 'FAILED', reason: 'BAD_NUMBER', numberClearedAt: null, payoutNumber: { msisdn } };
        return payable && numberRefused(refused, payable.msisdn) ? id : null;
      }),
    );
    return new Set(blocking.filter((id): id is string => id !== null));
  }

  private async present(rows: Row[], blocking: Set<string>): Promise<DeskPayoutDto[]> {
    const limitXaf = this.money.dailyMaxXaf;
    const now = await databaseNow(this.prisma);
    const [shops, gate, roomXaf, laterRoomXaf] = await Promise.all([
      shopContacts(
        this.prisma,
        rows.map((row) => row.storeId),
      ),
      this.doors.gate(),
      this.doors.roomXaf(this.prisma, now, limitXaf),
      // A day from now no call made counts any more: what is still taken is what waits to be asked.
      this.doors.roomXaf(this.prisma, new Date(now.getTime() + DAY_MS), limitXaf),
    ]);
    const stopped = !this.money.enabled || gate.stopped;
    return Promise.all(rows.map(async (row) => {
      const { id, storeId, day, amountXaf, status, reason, payoutNumber, disbursement } = row;
      const parts = disbursement.operations.map(({ amountXaf: partXaf, state, createdAt }) => ({ amountXaf: partXaf ?? 0, state, at: createdAt.toISOString() }));
      // Offered only where 08-14's door would open: nothing while a part is being asked, nor on an unknown one.
      const held = status === 'HELD' && disbursement.status === 'HELD';
      const queued = status === 'QUEUED' && disbursement.status === 'QUEUED';
      // One read for each held or refused row, 20 a page at most. A refused one's money is back with
      // the shop: any number the shop may be paid on would take it, not only the refused payout's.
      const notPayable = held
        ? !(await payableOn(this.prisma, row))
        : status === 'FAILED' && reason === 'REFUSED' && !(await payableNumberNow(this.prisma, storeId));
      const leftXaf = amountXaf - paidOf(parts);
      const overDailyMax = held && !notPayable && leftXaf > limitXaf;
      const noRoom = held && !notPayable && !overDailyMax && leftXaf > roomXaf;
      const roomAt = noRoom ? await this.fitsFrom(leftXaf + limitXaf - laterRoomXaf) : null;
      const actions: PayoutAction[] = [...(held && !notPayable && !overDailyMax && !noRoom ? (['resume'] as const) : []), ...(held || queued ? (['cancel'] as const) : []), ...(blocking.has(id) ? (['clearNumber'] as const) : [])];
      return {
        id,
        shopName: shops.get(storeId)!.name,
        day: day.toISOString().slice(0, 10),
        amountXaf,
        sentXaf: paidOf(parts),
        numberMasked: maskedNumber(payoutNumber.msisdn),
        status,
        reason,
        actions,
        notPayable,
        overDailyMax,
        noRoom,
        roomAt: roomAt?.toISOString() ?? null,
        // A part handed over is on its way whatever stops the next ones.
        waiting: queued && stopped,
        parts,
      };
    }));
  }
}
