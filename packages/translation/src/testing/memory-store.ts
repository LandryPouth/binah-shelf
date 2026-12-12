import type { MemoryEntry, TranslationStore } from "../core/ports.js";

/** A store in memory, for tests: counts its reads and writes, and can be told to fail. */
export class InMemoryStore implements TranslationStore {
  readonly entries = new Map<string, MemoryEntry>();
  reads = 0;
  failReads = false;

  async getMany(keys: string[]): Promise<Map<string, MemoryEntry>> {
    this.reads += 1;
    if (this.failReads) throw new Error("store down");
    return new Map(keys.flatMap((key) => (this.entries.has(key) ? [[key, this.entries.get(key)!] as const] : [])));
  }

  async putMany(entries: MemoryEntry[]): Promise<void> {
    for (const entry of entries) if (!this.entries.has(entry.key)) this.entries.set(entry.key, entry);
  }
}
