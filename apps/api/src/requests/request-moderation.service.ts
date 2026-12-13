import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * The owner's moderation after the fact (story 11-04, owner decision 7): a hidden request leaves
 * every list, the shops' included, and never turns FOUND. No queue. The admin desk journals it, in
 * the same transaction, through `journal`.
 */
@Injectable()
export class RequestModeration {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Hides the request `requestId`; `journal` runs in the transaction of the change, only when it
   * was not hidden yet (hidden twice: one line). 404 when there is no such request.
   */
  async hide(requestId: string, journal: (tx: Prisma.TransactionClient, request: { title: string }) => Promise<void>): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const request = await tx.bookRequest.findUnique({ where: { id: requestId }, select: { title: true, hiddenAt: true, photoUploadId: true } });
      if (!request) throw new ApiError(HttpStatus.NOT_FOUND, 'REQUEST_NOT_FOUND', 'Cette demande est introuvable.');
      // Its cover goes too: let go here and marked DISCARDED, so the reader cannot put it on a new
      // request (`RequestPhotos.take` wants READY); the daily photo cleanup destroys it (story 11-04).
      const now = new Date();
      const { count } = await tx.bookRequest.updateMany({ where: { id: requestId, hiddenAt: null }, data: { hiddenAt: now, photoUploadId: null, photoUrl: null } });
      if (count !== 1) return;
      if (request.photoUploadId) await tx.photoUpload.updateMany({ where: { id: request.photoUploadId, status: { not: 'DISCARDED' } }, data: { status: 'DISCARDED', discardedAt: now } });
      await journal(tx, { title: request.title });
    });
  }
}
