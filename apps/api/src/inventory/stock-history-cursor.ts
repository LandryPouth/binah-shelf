/**
 * The history's cursor (story 05-03): base64url of `createdAt|id` of the page's last line. Lines
 * are ordered by `(createdAt, id)` descending, so two movements of the same millisecond are never
 * skipped or repeated. Hostile input: checked part by part.
 */
export type HistoryCursor = { createdAt: Date; id: string };

export const HISTORY_CURSOR_MAX = 120;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export function encodeHistoryCursor({ createdAt, id }: HistoryCursor): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`).toString('base64url');
}

/** The cursor a client sent back, or null when it is not one of ours. */
export function decodeHistoryCursor(raw: string): HistoryCursor | null {
  if (raw.length > HISTORY_CURSOR_MAX || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  const [at, id, ...rest] = Buffer.from(raw, 'base64url').toString('utf8').split('|');
  if (rest.length || !at || !id || !ISO.test(at) || !UUID.test(id)) return null;
  const createdAt = new Date(at);
  return Number.isNaN(createdAt.getTime()) || createdAt.toISOString() !== at ? null : { createdAt, id };
}
