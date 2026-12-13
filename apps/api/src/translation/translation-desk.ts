import { TranslationService } from '@binah/translation/server';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { TranslationSwitchService } from './translation-switch.service.js';
import { type TranslationBudget, translationBudget } from './translation.config.js';

/** An author's day, for the owner: its key (`store:<id>`) and its billed characters. */
export type AuthorUsage = { authorKey: string; billedCharacters: number };

/** What /admin/translation shows (story 12-05, R8). */
export type TranslationOverview = {
  /** A provider is configured (a key, or the fake in development). */
  configured: boolean;
  enabled: boolean;
  changedAt: Date | null;
  budget: TranslationBudget;
  monthBilledCharacters: number;
  todayBilledCharacters: number;
  /** Today's five most costly shops, most first. */
  topAuthorsToday: AuthorUsage[];
  circuit: { open: false } | { open: true; reason: 'quota' | 'failures'; until: Date };
};

/** How many shops the overview names. */
export const TOP_AUTHORS = 5;

/** Midnight UTC of `now`'s day and of its month's 1st: the register's days are UTC. */
function utcBounds(now: Date): { day: Date; monthStart: Date } {
  return {
    day: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())),
    monthStart: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
  };
}

/**
 * The owner's view of machine translation (story 12-05, R8), for `admin` through
 * `translation/public`: the switch, this month's and today's billed characters against the
 * budgets, today's top shops (their keys: `admin` names them through `shops/public`), the
 * circuit. And the switch itself, journaled.
 */
@Injectable()
export class TranslationDesk {
  private readonly budget = translationBudget();

  constructor(
    private readonly prisma: PrismaService,
    private readonly translation: TranslationService,
    private readonly switches: TranslationSwitchService,
  ) {}

  async overview(now = new Date()): Promise<TranslationOverview> {
    const { day, monthStart } = utcBounds(now);
    const [state, month, today, top] = await Promise.all([
      this.switches.state(),
      this.prisma.translationUsage.aggregate({ where: { day: { gte: monthStart } }, _sum: { billedCharacters: true } }),
      this.prisma.translationUsage.aggregate({ where: { day }, _sum: { billedCharacters: true } }),
      this.prisma.translationUsage.groupBy({
        by: ['authorKey'],
        where: { day, authorKey: { startsWith: 'store:' } },
        _sum: { billedCharacters: true },
        orderBy: [{ _sum: { billedCharacters: 'desc' } }, { authorKey: 'asc' }],
        take: TOP_AUTHORS,
      }),
    ]);
    const circuit = this.translation.circuitState();
    return {
      configured: this.translation.configured,
      enabled: state.enabled,
      changedAt: state.changedAt,
      budget: this.budget,
      monthBilledCharacters: month._sum.billedCharacters ?? 0,
      todayBilledCharacters: today._sum.billedCharacters ?? 0,
      topAuthorsToday: top.map((row) => ({ authorKey: row.authorKey, billedCharacters: row._sum.billedCharacters ?? 0 })),
      circuit: circuit.open ? { open: true, reason: circuit.reason, until: new Date(circuit.until) } : { open: false },
    };
  }

  /** Turns translation on or off for `actorId`, journaled with `reason`. */
  setEnabled(actorId: string, enabled: boolean, reason: string) {
    return this.switches.setEnabled(actorId, enabled, reason);
  }
}
