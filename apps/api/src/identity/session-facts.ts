import type { SessionUser } from './public/session-user.js';

/** How long a proven second factor opens the guichet on its session (owner, 14/12). */
export const SECOND_FACTOR_TTL_MS = 12 * 60 * 60 * 1000;

/**
 * What the guard read about the caller's session along with the account (story 10-07), kept
 * beside the `SessionUser` rather than in it: `/v1/auth/me` returns the user as it is.
 */
export interface SessionFacts {
  /** `null` for a token issued before sessions were named (story 02-06). */
  sessionId: string | null;
  sessionExpiresAt: Date | null;
  secondFactorAt: Date | null;
}

const facts = new WeakMap<SessionUser, SessionFacts>();

export function rememberSessionFacts(user: SessionUser, sessionFacts: SessionFacts): SessionUser {
  facts.set(user, sessionFacts);
  return user;
}

export function sessionFactsOf(user: SessionUser | null | undefined): SessionFacts | undefined {
  return user ? facts.get(user) : undefined;
}

/** Until when this session's second factor opens the guichet: 12 hours, never beyond the session; `null` when it does not. */
export function secondFactorValidUntil(sessionFacts: SessionFacts | undefined, now = Date.now()): Date | null {
  if (!sessionFacts?.secondFactorAt || !sessionFacts.sessionExpiresAt) return null;
  const until = Math.min(sessionFacts.secondFactorAt.getTime() + SECOND_FACTOR_TTL_MS, sessionFacts.sessionExpiresAt.getTime());
  return until > now ? new Date(until) : null;
}
