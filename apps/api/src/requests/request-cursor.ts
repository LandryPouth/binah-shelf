/**
 * The cursor of « On cherche… »'s public lists (story 11-04): base64url of `rank|at|id` of the
 * page's last row, where `rank` is its « moi aussi » count (« Les plus demandés ») or 0, and `at`
 * its date of the tab's order (posted, or found). Rows are listed by `(rank, at, id)` descending,
 * so two rows of the same count and millisecond are never skipped or repeated. Hostile input:
 * checked part by part.
 */
export type RequestCursor = { rank: number; at: Date; id: string };

export const REQUEST_CURSOR_MAX = 120;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const RANK = /^(0|[1-9]\d{0,8})$/;

export function encodeRequestCursor({ rank, at, id }: RequestCursor): string {
  return Buffer.from(`${rank}|${at.toISOString()}|${id}`).toString('base64url');
}

/** The cursor a client sent back, or null when it is not one of ours. */
export function decodeRequestCursor(raw: string): RequestCursor | null {
  if (raw.length > REQUEST_CURSOR_MAX || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  const [rank, at, id, ...rest] = Buffer.from(raw, 'base64url').toString('utf8').split('|');
  if (rest.length || !rank || !at || !id || !RANK.test(rank) || !ISO.test(at) || !UUID.test(id)) return null;
  const date = new Date(at);
  return Number.isNaN(date.getTime()) || date.toISOString() !== at ? null : { rank: Number(rank), at: date, id };
}
