import type { AuditPageLine } from '../audit/public/index.js';
import { firstNameAndInitial } from '../common/first-name-and-initial.js';
import { maskPhone } from '../phone-verification/public/index.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { AccountAuthor } from '../identity/public/index.js';
import type { ShopLabel } from '../shops/public/index.js';
import type { JournalActorDto, JournalChangeDto, JournalLineDto, JournalSubjectDto } from './journal.dto.js';
import { kindOf } from './journal-kinds.js';

/**
 * What the journal holds for the platform's own use (a callback request, a Cloudinary asset, the migration that
 * applied a change, 03-07; the ref naming an order's line, 09-01; the operation behind a payment's line, 08-01;
 * the line an undo of the owner's money undoes, 08-16; the rating whose comment was hidden, 18-04): never shown as a change.
 */
const INTERNAL_FIELDS = new Set(['requestId', 'sourceId', 'publicId', 'appliedBy', 'orderRef', 'operationId', 'reversesId', 'ratingId']);
/** A number in E.164 (`+237…`), wherever it sits in `before` / `after`. */
const E164 = /^\+\d{8,15}$/;

/** What the presenter needs besides the line: who reads, the platform's id, and the names of one page. */
export type JournalNames = {
  viewerId: string;
  systemId: string;
  accounts: ReadonlyMap<string, AccountAuthor>;
  shops: ReadonlyMap<string, ShopLabel>;
};

/** A value as one line of « avant → après »: a number masked, a scalar as text, anything else as JSON. */
function shown(value: Prisma.JsonValue | undefined): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') return E164.test(value) ? maskPhone(value) : value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value, (_key, inner: unknown) => (typeof inner === 'string' && E164.test(inner) ? maskPhone(inner) : inner));
}

function fields(value: Prisma.JsonValue): Record<string, Prisma.JsonValue> {
  if (value === null) return {};
  if (typeof value === 'object' && !Array.isArray(value)) return value as Record<string, Prisma.JsonValue>;
  return { value };
}

/** The fields `before` or `after` hold, each with both sides; an internal id is left out. */
export function changesOf(before: Prisma.JsonValue, after: Prisma.JsonValue): JournalChangeDto[] {
  const from = fields(before);
  const to = fields(after);
  const names = [...new Set([...Object.keys(from), ...Object.keys(to)])].filter((name) => !INTERNAL_FIELDS.has(name));
  return names.map((field) => ({ field, before: shown(from[field]), after: shown(to[field]) }));
}

/** Who wrote a line as the guichet names them: « Vous », the platform, a first name and initial, or a deleted account. */
export function actorOf(actorId: string, names: Pick<JournalNames, 'viewerId' | 'systemId' | 'accounts'>): JournalActorDto {
  if (actorId === names.viewerId) return { type: 'you', name: null };
  if (actorId === names.systemId) return { type: 'system', name: null };
  const author = names.accounts.get(actorId);
  return author && !author.deleted ? { type: 'account', name: firstNameAndInitial(author.name) } : { type: 'deleted', name: null };
}

function subjectOf(line: AuditPageLine, names: JournalNames): JournalSubjectDto {
  const id = line.subjectId;
  switch (line.subjectType) {
    case 'Store': {
      const shop = names.shops.get(id);
      return { type: 'shop', id, name: shop?.name ?? null, openable: shop?.status === 'PENDING' };
    }
    case 'User': {
      const account = names.accounts.get(id);
      return { type: 'account', id, name: account && !account.deleted ? firstNameAndInitial(account.name) : null, openable: false };
    }
    case 'BookEdition': {
      const isbn = fields(line.before).isbn ?? fields(line.after).isbn;
      return { type: 'edition', id, name: typeof isbn === 'string' ? isbn : null, openable: false };
    }
    case 'Order': {
      // The order's ref, written on the line itself (story 09-01, review round 2): the owner reads which order.
      const ref = fields(line.after).orderRef ?? fields(line.before).orderRef;
      // A dispute's line (09-04, 09-05) names its dispute: the guichet opens it from the journal, even once decided.
      const disputeId = fields(line.after).disputeId ?? fields(line.before).disputeId;
      return {
        type: 'order',
        id,
        name: typeof ref === 'string' ? ref : null,
        openable: false,
        ...(typeof disputeId === 'string' && UUID.test(disputeId) ? { disputeId } : {}),
      };
    }
    case 'TranslationSwitch':
    case 'MoneyOutGate':
    case 'PricingSetting':
      return { type: 'setting', id, name: null, openable: false };
    default:
      return { type: 'other', id, name: null, openable: false };
  }
}

export function presentLine(line: AuditPageLine, names: JournalNames): JournalLineDto {
  return {
    id: line.id,
    action: line.action,
    kind: kindOf(line.action),
    actor: actorOf(line.actorId, names),
    subject: subjectOf(line, names),
    reason: line.reason,
    changes: changesOf(line.before, line.after),
    createdAt: line.createdAt.toISOString(),
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** « Plus ancien »: the last line of a page, as an opaque cursor. */
export function cursorOf(line: { createdAt: Date; id: string }): string {
  return Buffer.from(`${line.createdAt.toISOString()}|${line.id}`, 'utf8').toString('base64url');
}

/** The line a cursor names, or null when it is not one this route wrote. */
export function readCursor(cursor: string): { createdAt: Date; id: string } | null {
  const [at, id, ...rest] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  if (rest.length > 0 || !at || !id || !UUID.test(id)) return null;
  const createdAt = new Date(at);
  return Number.isNaN(createdAt.getTime()) || createdAt.toISOString() !== at ? null : { createdAt, id };
}
