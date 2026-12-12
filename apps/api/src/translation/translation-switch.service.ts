import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** The switch's single row (the migration's CHECK refuses any other id). */
export const TRANSLATION_SWITCH_ID = 'c0ffee00-1205-4000-8000-000000000001';

/** How long a read trusts the switch it last read (story 12-05, R7): another instance's change shows within it. */
export const SWITCH_CACHE_MS = 30_000;

/** The journal's code of a change of the switch. */
export const TRANSLATION_SWITCHED = 'TRANSLATION_SWITCHED';

export type SwitchState = { enabled: boolean; changedAt: Date | null };

/**
 * The owner's switch of machine translation (story 12-05, R7): off until the owner turns it on.
 * Reads go through a 30 s cache (`isEnabled`, every book page); a change is journaled in the same
 * transaction (who, when, why, before, after) and seen at once by this instance. A missing row
 * reads as off.
 */
@Injectable()
export class TranslationSwitchService {
  private cached: { enabled: boolean; at: number } | null = null;
  /** Bumped by each change on this instance: a read started before it never writes its older state back. */
  private generation = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async isEnabled(): Promise<boolean> {
    const now = Date.now();
    if (this.cached && now - this.cached.at < SWITCH_CACHE_MS) return this.cached.enabled;
    const generation = this.generation;
    const { enabled } = await this.state();
    if (generation === this.generation) this.cached = { enabled, at: now };
    return enabled;
  }

  /** The switch as stored now (no cache): what /admin/translation shows. */
  async state(): Promise<SwitchState> {
    const row = await this.prisma.translationSwitch.findUnique({ where: { id: TRANSLATION_SWITCH_ID }, select: { enabled: true, changedAt: true } });
    return row ?? { enabled: false, changedAt: null };
  }

  /**
   * Turns translation on or off, journaled with the admin's reason. Asking for the state it is
   * already in changes and journals nothing.
   */
  async setEnabled(actorId: string, enabled: boolean, reason: string): Promise<SwitchState> {
    const next = await this.prisma.$transaction(async (tx) => {
      // The row locked: two admins switching at once are journaled in order, each with its true « before ».
      const [current] = await tx.$queryRaw<{ enabled: boolean; changedAt: Date | null }[]>`
        SELECT "enabled", "changedAt" FROM "TranslationSwitch" WHERE "id" = ${TRANSLATION_SWITCH_ID}::uuid FOR UPDATE`;
      const before = current?.enabled ?? false;
      if (current && before === enabled) return current;
      const changedAt = new Date();
      await tx.translationSwitch.upsert({
        where: { id: TRANSLATION_SWITCH_ID },
        create: { id: TRANSLATION_SWITCH_ID, enabled, changedAt, changedById: actorId },
        update: { enabled, changedAt, changedById: actorId },
      });
      await this.audit.record(tx, {
        actorId,
        action: TRANSLATION_SWITCHED,
        subjectType: 'TranslationSwitch',
        subjectId: TRANSLATION_SWITCH_ID,
        reason,
        before: { enabled: before },
        after: { enabled },
      });
      return { enabled, changedAt };
    });
    this.generation += 1;
    this.cached = { enabled: next.enabled, at: Date.now() };
    return next;
  }
}
