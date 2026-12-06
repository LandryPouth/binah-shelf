import type { BookFormat, Prisma, Rayon, ReferenceStatus } from '../generated/prisma/client.js';
import { DUPLICATE_SHOWN_FROM } from './edition-review.js';

/*
 * What the desk reads of the proposed references (story 04-05): the queue of pending editions,
 * oldest first, and one reference in full. Catalogue rows only; the copies come from
 * `listings/public` and the proposing shop from `shops/public`, put together by the admin service.
 */

type Db = Pick<Prisma.TransactionClient, 'bookEdition'>;

/** The queue answers at most this many references. */
export const REFERENCE_QUEUE_MAX = 200;

/** The likely duplicate a proposal was compared with (04-04), only from DUPLICATE_SHOWN_FROM. */
export type DuplicateOf = {
  editionId: string;
  workId: string;
  score: number;
  title: string;
  author: string;
  isbn: string | null;
  publisher: string | null;
  publishedYear: number | null;
  format: BookFormat | null;
  /** Approved edition of an approved work: a merge target. Else another shop's pending proposal. */
  status: ReferenceStatus;
};

export type QueuedReference = {
  id: string;
  workId: string;
  title: string;
  author: string;
  isbn: string | null;
  /** The check line of a row without a likely duplicate (board Admin-guichet): are they filled? */
  publisher: string | null;
  publishedYear: number | null;
  submittedAt: Date;
  /** A new book (its work waits too), not « une autre édition » of an approved work. */
  newWork: boolean;
  proposedByStoreId: string;
  duplicate: DuplicateOf | null;
};

export type DeskReference = QueuedReference & {
  language: string | null;
  rayon: Rayon | null;
  summary: string | null;
  workStatus: ReferenceStatus;
  status: ReferenceStatus;
  refusedIsbn: string | null;
  format: BookFormat | null;
  pages: number | null;
  reviewedAt: Date | null;
  reviewNote: string | null;
};

const DUPLICATE_COLUMNS = {
  id: true,
  bookId: true,
  status: true,
  isbn: true,
  publisher: true,
  publishedYear: true,
  format: true,
  book: { select: { title: true, author: true, status: true } },
} as const;

const COLUMNS = {
  id: true,
  bookId: true,
  status: true,
  isbn: true,
  refusedIsbn: true,
  publisher: true,
  publishedYear: true,
  format: true,
  pages: true,
  submittedAt: true,
  reviewedAt: true,
  reviewNote: true,
  proposedByStoreId: true,
  duplicateScore: true,
  duplicateOf: { select: DUPLICATE_COLUMNS },
  book: { select: { title: true, author: true, language: true, rayon: true, summary: true, status: true } },
} as const satisfies Prisma.BookEditionSelect;

type Row = Prisma.BookEditionGetPayload<{ select: typeof COLUMNS }>;

function duplicateOf(row: Row): DuplicateOf | null {
  const dup = row.duplicateOf;
  if (!dup || row.duplicateScore === null || row.duplicateScore < DUPLICATE_SHOWN_FROM) return null;
  return {
    editionId: dup.id,
    workId: dup.bookId,
    score: row.duplicateScore,
    title: dup.book.title,
    author: dup.book.author,
    isbn: dup.isbn,
    publisher: dup.publisher,
    publishedYear: dup.publishedYear,
    format: dup.format,
    status: dup.status === 'APPROVED' && dup.book.status === 'APPROVED' ? 'APPROVED' : dup.status === 'REFUSED' || dup.book.status === 'REFUSED' ? 'REFUSED' : 'PENDING_REVIEW',
  };
}

function toQueued(row: Row): QueuedReference {
  return {
    id: row.id,
    workId: row.bookId,
    title: row.book.title,
    author: row.book.author,
    isbn: row.isbn,
    publisher: row.publisher,
    publishedYear: row.publishedYear,
    // Every proposal names its shop and when (CHECK BookEdition_pending_proposed); a desk row always does.
    submittedAt: row.submittedAt!,
    newWork: row.book.status !== 'APPROVED',
    proposedByStoreId: row.proposedByStoreId!,
    duplicate: duplicateOf(row),
  };
}

/** The pending references, oldest first (index BookEdition_status_submittedAt_idx), at most REFERENCE_QUEUE_MAX. */
export async function pendingReferences(db: Db): Promise<QueuedReference[]> {
  const rows = await db.bookEdition.findMany({
    where: { status: 'PENDING_REVIEW' },
    orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
    take: REFERENCE_QUEUE_MAX,
    select: COLUMNS,
  });
  return rows.map(toQueued);
}

/** How many references wait, the queue's cap aside (« 200 premières sur 214 », P3-14). */
export function pendingReferenceCount(db: Db): Promise<number> {
  return db.bookEdition.count({ where: { status: 'PENDING_REVIEW' } });
}

/** A proposed reference in full, whatever became of it; null for an unknown id or the catalogue's own edition. */
export async function deskReference(db: Db, editionId: string): Promise<DeskReference | null> {
  const row = await db.bookEdition.findFirst({ where: { id: editionId, proposedByStoreId: { not: null } }, select: COLUMNS });
  if (!row) return null;
  return {
    ...toQueued(row),
    language: row.book.language,
    rayon: row.book.rayon,
    summary: row.book.summary,
    workStatus: row.book.status,
    status: row.status,
    refusedIsbn: row.refusedIsbn,
    format: row.format,
    pages: row.pages,
    reviewedAt: row.reviewedAt,
    reviewNote: row.reviewNote,
  };
}
