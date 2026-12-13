/**
 * At most this many cover lookups a minute for the API process (story 15-01): well under Open
 * Library's 100 per 5 minutes per IP. Past it, a lookup answers « unknown, try later ».
 */
export const COVER_LOOKUPS_PER_MINUTE = 20;
const WINDOW_MS = 60_000;

/** A sliding minute of the lookups taken; a refused one is not counted. One per process. */
export class CoverBudget {
  private readonly taken: number[] = [];

  constructor(private readonly perMinute = COVER_LOOKUPS_PER_MINUTE) {}

  /** Takes one lookup at `now` (ms) when the last minute has room, and says whether it did. */
  take(now = Date.now()): boolean {
    while (this.taken.length > 0 && this.taken[0]! <= now - WINDOW_MS) this.taken.shift();
    if (this.taken.length >= this.perMinute) return false;
    this.taken.push(now);
    return true;
  }
}
