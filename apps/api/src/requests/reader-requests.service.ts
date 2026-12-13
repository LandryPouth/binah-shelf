import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { expiryOf } from './request-rules.js';
import type { CreateRequestDto, MyRequestDto } from './requests.dto.js';

/** The most requests « Mes demandes » lists (newest first). */
const MINE_MAX = 100;

const MINE_SELECT = {
  id: true,
  title: true,
  city: true,
  status: true,
  createdAt: true,
  expiresAt: true,
  // Only approved shops speak to readers (decision of 01/12/2026); oldest answer first.
  answers: {
    where: { store: { status: 'APPROVED' } },
    orderBy: { createdAt: 'asc' },
    select: { priceXaf: true, createdAt: true, store: { select: { name: true } } },
  },
} satisfies Prisma.BookRequestSelect;

type MineRow = Prisma.BookRequestGetPayload<{ select: typeof MINE_SELECT }>;

/**
 * The reader's side of « On cherche… » (story 11-01): post a request, read their own with the
 * shops' answers. Keyed on the session's user only.
 */
@Injectable()
export class ReaderRequestsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, { title, city }: CreateRequestDto): Promise<MyRequestDto> {
    const createdAt = new Date();
    const row = await this.prisma.bookRequest.create({
      data: { userId, title, city, createdAt, expiresAt: expiryOf(createdAt) },
      select: MINE_SELECT,
    });
    return view(row);
  }

  async mine(userId: string): Promise<MyRequestDto[]> {
    const rows = await this.prisma.bookRequest.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: MINE_MAX, select: MINE_SELECT });
    return rows.map(view);
  }

  /** The account deletion hook: no reader data remains, the shops' answers go with their request. */
  async forgetReader(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.bookRequest.deleteMany({ where: { userId } });
  }
}

function view(row: MineRow): MyRequestDto {
  return {
    id: row.id,
    title: row.title,
    city: row.city,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    answers: row.answers.map((answer) => ({ shopName: answer.store.name, priceXaf: answer.priceXaf, answeredAt: answer.createdAt.toISOString() })),
  };
}
