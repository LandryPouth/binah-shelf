/**
 * How much one day may cost (story 12-05, R5): the app's ceiling of billed characters, and each
 * author's (the shop of a copy). A text that would pass either is not sent: the reader gets the
 * original, `skipped`. The figures are the host's (env, with defaults); usage comes from the
 * register (`UsageLedger`), counted in UTC days.
 */

export type Budget = {
  /** Billed characters a day for the whole app. */
  appDailyCharacters: number;
  /** Billed characters a day for one author (a shop). */
  authorDailyCharacters: number;
};

/** Today's billed characters: the app's, and those of the authors asked about. */
export type UsageToday = { app: number; byAuthor: Map<string, number> };

/** A text about to be sent: whose it is, what it would cost (its characters, as the provider bills them). */
export type PlannedCost = { author: string; characters: number };

/**
 * For each planned text, in order, whether it fits: today's usage plus what this request already
 * plans, under both ceilings.
 */
export function withinBudget(planned: readonly PlannedCost[], today: UsageToday, budget: Budget): boolean[] {
  let app = today.app;
  const byAuthor = new Map(today.byAuthor);
  return planned.map(({ author, characters }) => {
    const authorUsed = byAuthor.get(author) ?? 0;
    if (app + characters > budget.appDailyCharacters || authorUsed + characters > budget.authorDailyCharacters) return false;
    app += characters;
    byAuthor.set(author, authorUsed + characters);
    return true;
  });
}

/** The UTC day of `now`, `YYYY-MM-DD`: the register's day. */
export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}
