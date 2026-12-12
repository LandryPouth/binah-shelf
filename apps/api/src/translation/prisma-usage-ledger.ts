import type { UsageLedger, UsageRow, UsageToday } from '@binah/translation';
import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';

/** A UTC day (`YYYY-MM-DD`) as Postgres' `DATE`. */
const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

/**
 * The register in `TranslationUsage` (story 12-05, R6): one row per UTC day, author and
 * provider, summed in one statement per row (two instances adding at once both count). Never a text.
 */
export class PrismaUsageLedger implements UsageLedger {
  constructor(private readonly prisma: PrismaService) {}

  async today(day: string, authors: string[]): Promise<UsageToday> {
    const date = asDate(day);
    const [all, mine] = await Promise.all([
      this.prisma.translationUsage.aggregate({
        where: { day: date },
        _sum: { billedCharacters: true },
      }),
      authors.length
        ? this.prisma.translationUsage.groupBy({
            by: ['authorKey'],
            where: { day: date, authorKey: { in: authors } },
            _sum: { billedCharacters: true },
          })
        : Promise.resolve([]),
    ]);
    const byAuthor = new Map<string, number>(
      authors.map((author) => [author, 0]),
    );
    for (const row of mine)
      byAuthor.set(row.authorKey, row._sum.billedCharacters ?? 0);
    return { app: all._sum.billedCharacters ?? 0, byAuthor };
  }

  /**
   * Each row on its own: one the database refuses (an author key the CHECK does not know yet,
   * such as a future account author) never loses the others. The first refusal is thrown once
   * every row was tried, so the caller still logs it.
   */
  async record(rows: UsageRow[]): Promise<void> {
    let refused: unknown = null;
    for (const row of rows) {
      try {
        await this.write(row);
      } catch (error) {
        refused ??= error;
      }
    }
    if (refused !== null) throw refused;
  }

  private async write(row: UsageRow): Promise<void> {
    await this.prisma.$executeRaw(Prisma.sql`
        INSERT INTO "TranslationUsage" ("day", "authorKey", "provider", "billedCharacters", "calls", "failures")
        VALUES (${asDate(row.day)}::date, ${row.author}, ${row.provider}, ${row.billedCharacters}, ${row.calls}, ${row.failures})
        ON CONFLICT ("day", "authorKey", "provider") DO UPDATE SET
          "billedCharacters" = "TranslationUsage"."billedCharacters" + EXCLUDED."billedCharacters",
          "calls" = "TranslationUsage"."calls" + EXCLUDED."calls",
          "failures" = "TranslationUsage"."failures" + EXCLUDED."failures"`);
  }
}
