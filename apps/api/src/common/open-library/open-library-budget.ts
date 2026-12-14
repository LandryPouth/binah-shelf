/**
 * At most this many Open Library requests a minute for the API process: 75 per 5 minutes, under
 * Open Library's 100 per 5 minutes per IP with room for a second process on the same address
 * (review P2-1 of story 15-01). Shared by the covers of story 15-01 and the title links of story
 * 15-05: one budget for the process (`OPEN_LIBRARY_BUDGET`). Past it, a lookup answers « unknown,
 * try later »; so does Open Library's own 403 when several processes share an IP anyway.
 */
export const OPEN_LIBRARY_LOOKUPS_PER_MINUTE = 15;
const WINDOW_MS = 60_000;

/** A sliding minute of the lookups taken; a refused one is not counted. One per process. */
export class OpenLibraryBudget {
  private readonly taken: number[] = [];

  constructor(private readonly perMinute = OPEN_LIBRARY_LOOKUPS_PER_MINUTE) {}

  /**
   * Takes one lookup at `now` (ms) when the last minute has room, and says whether it did. A
   * background job asks for `'half'`: it is refused once half the minute is gone (rounded down), so
   * a seller's cover lookup always finds the other half (story 15-05, review round 1, P2-1).
   */
  take(now = Date.now(), share: 'all' | 'half' = 'all'): boolean {
    while (this.taken.length > 0 && this.taken[0]! <= now - WINDOW_MS) this.taken.shift();
    const limit = share === 'half' ? Math.floor(this.perMinute / 2) : this.perMinute;
    if (this.taken.length >= limit) return false;
    this.taken.push(now);
    return true;
  }
}

/** The process's one budget: the covers (listings) and the title links (catalog) both take from it. */
export const OPEN_LIBRARY_BUDGET = new OpenLibraryBudget();
