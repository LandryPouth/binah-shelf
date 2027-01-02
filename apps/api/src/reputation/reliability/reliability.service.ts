import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ownApprovedOrSuspendedShop } from '../../shops/public/index.js';
import { levelOf, RELIABILITY_CONFIG, type ReliabilityConfig, yearBefore } from './reliability-rules.js';
import type { ReliabilityDto } from './reliability.dto.js';

/** The faults a page shows at most; all the live ones weigh in the level. */
const FAULTS_SHOWN = 50;

type Party = { readerId: string } | { storeId: string };

/**
 * What each party reads of itself (story 18-01): the level, worked out from the facts at each read,
 * the orders counted and the live faults. Only ever the caller's own: the reader is the session's,
 * the shop is the one that account owns. Never anyone else's.
 */
@Injectable()
export class ReliabilityService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(RELIABILITY_CONFIG) private readonly config: ReliabilityConfig,
  ) {}

  mine(userId: string, now = new Date()): Promise<ReliabilityDto> {
    return this.read({ readerId: userId }, now);
  }

  /** The caller's own shop, approved or suspended; else 403 `SHOP_NOT_APPROVED`. */
  async ofShop(ownerId: string, now = new Date()): Promise<ReliabilityDto> {
    const shop = await ownApprovedOrSuspendedShop(this.prisma, ownerId);
    return this.read({ storeId: shop.id }, now);
  }

  private async read(party: Party, now: Date): Promise<ReliabilityDto> {
    const { since } = this.config;
    const facts: Prisma.ReliabilityFactWhereInput = 'readerId' in party ? { readerId: party.readerId, forReader: true } : { storeId: party.storeId, forShop: true };
    const against: Prisma.ReliabilityFaultWhereInput = 'readerId' in party ? { userId: party.readerId } : { storeId: party.storeId };
    const [handedOver, faults] = await Promise.all([
      this.prisma.reliabilityFact.count({ where: { ...facts, at: { gt: yearBefore(now), gte: since } } }),
      this.prisma.reliabilityFault.findMany({
        where: { ...against, voidedAt: null, expiresAt: { gt: now }, at: { gte: since } },
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
        select: { kind: true, halfPoints: true, orderRef: true, title: true, at: true, expiresAt: true },
      }),
    ]);
    return {
      level: levelOf(handedOver, faults.reduce((sum, fault) => sum + fault.halfPoints, 0)),
      handedOver,
      faults: faults.slice(0, FAULTS_SHOWN).map((fault) => ({
        kind: fault.kind,
        points: fault.halfPoints / 2,
        orderRef: fault.orderRef,
        title: fault.title,
        at: fault.at,
        until: fault.expiresAt,
      })),
      moreFaults: Math.max(0, faults.length - FAULTS_SHOWN),
    };
  }
}
