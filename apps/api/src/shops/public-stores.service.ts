import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { PublicStoreDto } from './public-stores.dto.js';

@Injectable()
export class PublicStoresService {
  constructor(private readonly prisma: PrismaService) {}

  /** The approved shop of `slug`; null for any other status as for an unknown slug. */
  findApproved(slug: string): Promise<PublicStoreDto | null> {
    return this.prisma.store.findFirst({
      where: { slug, status: 'APPROVED' },
      select: { slug: true, name: true, city: true, district: true },
    });
  }
}
