import type { MemoryEntry, TranslationStore } from '@binah/translation';
import type { PrismaService } from '../prisma/prisma.service.js';

/**
 * The translation memory in `TranslationMemory` (story 12-04): read by key, each hit's
 * `lastUsedAt` touched; new entries added, an entry already kept (two pages at once) left as it is.
 */
export class PrismaTranslationStore implements TranslationStore {
  constructor(private readonly prisma: PrismaService) {}

  async getMany(keys: string[]): Promise<Map<string, MemoryEntry>> {
    if (keys.length === 0) return new Map();
    const rows = await this.prisma.translationMemory.findMany({
      where: { key: { in: keys } },
      select: { key: true, targetLang: true, text: true, detectedSourceLang: true, provider: true, billedCharacters: true },
    });
    if (rows.length > 0) await this.prisma.translationMemory.updateMany({ where: { key: { in: rows.map((r) => r.key) } }, data: { lastUsedAt: new Date() } });
    return new Map(rows.map((row) => [row.key, row]));
  }

  async putMany(entries: MemoryEntry[]): Promise<void> {
    if (entries.length === 0) return;
    await this.prisma.translationMemory.createMany({ data: entries, skipDuplicates: true });
  }
}
