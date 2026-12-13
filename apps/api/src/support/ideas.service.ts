import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import type { Prisma } from '../generated/prisma/client.js';
import { accountAuthors, lockActiveAccount, type SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { IdeaDto, IdeaListDto } from './ideas.dto.js';

/** Two identical texts from one account within this time make one idea (a double tap, a resend). */
const DUPLICATE_WINDOW_MS = 60_000;
/** The read ideas the guichet lists under the unread ones: the newest, enough for a desk. */
const READ_SHOWN = 100;
/** Unread ideas listed at most; the tab count stays the full `count()`. */
const UNREAD_SHOWN = 200;

/** « Aïcha N. »: the first name and the last name's initial; a single name stays as it is. */
export function firstNameAndInitial(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = words[0]!;
  if (words.length === 1) return first;
  const initial = [...words[words.length - 1]!][0]!.toLocaleUpperCase('fr');
  return `${first} ${initial}.`;
}

/**
 * « Une idée ? » (story 10-01): an account sends, the owner reads and marks read. Owns `Idea`
 * (`idea-writes.spec.ts`). The daily cap is the route's per-account limit (`perUserIdea`).
 */
@Injectable()
export class IdeasService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Saves the idea of the session's account, with its role and language read at sending. Under
   * a lock per account, so two identical texts in a minute (a double tap) make one row: the
   * second answers the first. A deleted account (between the session check and now) gets 401.
   */
  async send(user: SessionUser, text: string, page: string | null): Promise<{ id: string }> {
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockActiveAccount(tx, user.id))) throw new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Vous devez être connecté.');
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ideas:${user.id}`}))`;
      const same = await tx.idea.findFirst({
        where: { authorId: user.id, text, createdAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) } },
        select: { id: true },
      });
      if (same) return same;
      const account = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { role: true, locale: true } });
      return tx.idea.create({ data: { authorId: user.id, role: account.role, locale: account.locale, text, page }, select: { id: true } });
    });
  }

  /** The guichet's « Idées »: unread first (all of them), then the newest read ones; newest first in each. */
  async list(state: 'unread' | 'all'): Promise<IdeaListDto> {
    const select = { id: true, text: true, page: true, role: true, locale: true, authorId: true, createdAt: true, readAt: true } as const;
    const [unread, unreadCount] = await Promise.all([
      this.prisma.idea.findMany({ where: { readAt: null }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: UNREAD_SHOWN, select }),
      this.unreadCount(),
    ]);
    const read =
      state === 'all'
        ? await this.prisma.idea.findMany({ where: { readAt: { not: null } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: READ_SHOWN, select })
        : [];
    const rows = [...unread, ...read];
    const authors = await accountAuthors(this.prisma, rows.flatMap((row) => (row.authorId ? [row.authorId] : [])));
    return {
      unreadCount,
      items: rows.map((row): IdeaDto => {
        const author = row.authorId ? authors.get(row.authorId) : undefined;
        return {
          id: row.id,
          text: row.text,
          page: row.page,
          role: row.role,
          locale: row.locale,
          author: author && !author.deleted ? { name: firstNameAndInitial(author.name), deleted: false } : { name: null, deleted: true },
          createdAt: row.createdAt.toISOString(),
          readAt: row.readAt?.toISOString() ?? null,
        };
      }),
    };
  }

  /** Unread ideas, counted (the tab count of every guichet page). */
  unreadCount(): Promise<number> {
    return this.prisma.idea.count({ where: { readAt: null } });
  }

  /** Marks an idea read; again is a no-op (the first time is kept). */
  async markRead(id: string): Promise<void> {
    const found = await this.prisma.idea.findUnique({ where: { id }, select: { readAt: true } });
    if (!found) throw new ApiError(HttpStatus.NOT_FOUND, 'IDEA_NOT_FOUND', 'Cette idée est introuvable.');
    if (found.readAt) return;
    await this.prisma.idea.updateMany({ where: { id, readAt: null }, data: { readAt: new Date() } });
  }

  /** The account deletion's hook: the ideas stay, without author. */
  async forgetAuthor(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.idea.updateMany({ where: { authorId: userId }, data: { authorId: null } });
  }
}
