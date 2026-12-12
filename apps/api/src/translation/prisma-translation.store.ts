import type { MemoryEntry, TranslationStore } from '@binah/translation';
import type { PrismaService } from '../prisma/prisma.service.js';

/** An entry's `lastUsedAt` is written again only once it is older than this: a day. */
const TOUCH_AFTER_MS = 24 * 60 * 60 * 1000;

/**
 * The translation memory in `TranslationMemory` (story 12-04): read by key, each hit's
 * `lastUsedAt` touched at most once a day; new entries added, an entry already kept (two pages at once) left as it is.
 */
export class PrismaTranslationStore implements TranslationStore {
  constructor(private readonly prisma: PrismaService) {}

  async getMany(keys: string[]): Promise<Map<string, MemoryEntry>> {
    if (keys.length === 0) return new Map();
    const rows = await this.prisma.translationMemory.findMany({
      where: { key: { in: keys } },
      select: { key: true, targetLang: true, text: true, detectedSourceLang: true, provider: true, billedCharacters: true },
    });
    // `lastUsedAt` says which entries still serve (a later purge); a day's precision is enough,
    // so a page read many times a day writes it once, not on every hit.
    if (rows.length > 0) {
      const now = new Date();
      await this.prisma.translationMemory.updateMany({
        where: { key: { in: rows.map((r) => r.key) }, lastUsedAt: { lt: new Date(now.getTime() - TOUCH_AFTER_MS) } },
        data: { lastUsedAt: now },
      });
    }
    return new Map(rows.map((row) => [row.key, row]));
  }

  async putMany(entries: MemoryEntry[]): Promise<void> {
    if (entries.length === 0) return;
    await this.prisma.translationMemory.createMany({ data: entries, skipDuplicates: true });
  }
}
