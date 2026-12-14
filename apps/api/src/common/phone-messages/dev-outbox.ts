import { maskPhone } from './phone-mask.js';

/** What one simulated send was: a code (epic 03), a template message (11-01) or a plain text reply (11-02). */
export interface DevOutboxEntry {
  wamid: string;
  /** The number, for playing a reply from it; never returned as is (`phoneMasked`). */
  phoneE164: string;
  phoneMasked: string;
  /** `code`, a message template, or `text`. */
  template: string;
  language: string;
  params: readonly string[];
  at: Date;
}

/** The most entries kept: the dev page lists the last 50. */
export const DEV_OUTBOX_SIZE = 50;

const entries: DevOutboxEntry[] = [];

/**
 * The simulated outbox of development and tests (story 11-02): every dev sender records what it
 * would have sent, in this process's memory only (no table, nothing kept across restarts). The dev
 * page `/dev/whatsapp` lists it and plays statuses and replies for its messages.
 */
export const devOutbox = {
  record(entry: Omit<DevOutboxEntry, 'phoneMasked' | 'at'>, at = new Date()): void {
    entries.unshift({ ...entry, phoneMasked: maskPhone(entry.phoneE164), at });
    entries.length = Math.min(entries.length, DEV_OUTBOX_SIZE);
  },
  list(): readonly DevOutboxEntry[] {
    return entries;
  },
  find(wamid: string): DevOutboxEntry | undefined {
    return entries.find((entry) => entry.wamid === wamid);
  },
  clear(): void {
    entries.length = 0;
  },
};
