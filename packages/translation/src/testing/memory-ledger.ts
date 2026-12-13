import type { UsageToday } from "../core/budgets.js";
import type { UsageLedger, UsageRow } from "../core/ports.js";

/** A register in memory, for tests: one row per day, author and provider, summed. */
export class InMemoryLedger implements UsageLedger {
  readonly rows: UsageRow[] = [];

  add(row: UsageRow): void {
    const same = this.rows.find((r) => r.day === row.day && r.author === row.author && r.provider === row.provider);
    if (!same) return void this.rows.push({ ...row });
    same.billedCharacters += row.billedCharacters;
    same.calls += row.calls;
    same.failures += row.failures;
  }

  async today(day: string, authors: string[]): Promise<UsageToday> {
    const todays = this.rows.filter((r) => r.day === day);
    const byAuthor = new Map<string, number>();
    for (const author of authors) byAuthor.set(author, todays.filter((r) => r.author === author).reduce((sum, r) => sum + r.billedCharacters, 0));
    return { app: todays.reduce((sum, r) => sum + r.billedCharacters, 0), byAuthor };
  }

  async record(rows: UsageRow[]): Promise<void> {
    for (const row of rows) this.add(row);
  }
}
