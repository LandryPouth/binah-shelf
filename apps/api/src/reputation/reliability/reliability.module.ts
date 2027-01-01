import { Module, type OnModuleInit } from '@nestjs/common';
import { AuditModule } from '../../audit/public/index.js';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../../identity/public/index.js';
import { VerifiedPhonesModule } from '../../phone-verification/public/index.js';
import { ReliabilityFacts } from './reliability-facts.service.js';
import { ReliabilityJob } from './reliability-job.service.js';
import { RELIABILITY_CONFIG, RELIABILITY_SINCE, type ReliabilityConfig } from './reliability-rules.js';
import { ReliabilityController } from './reliability.controller.js';
import { ReliabilityService } from './reliability.service.js';
import { SellerReliabilityController } from './seller-reliability.controller.js';

/**
 * Reliability (story 18-01): facts about readers and shops, from handed-over orders, disputes the
 * owner decided, missed acceptance deadlines and listings removed as misleading; each party reads its
 * own. Uses only the `public/` of orders, disputes, moderation, listings, shops, identity, audit and
 * phone-verification (`reputation-boundaries`); never payments. Owns `ReliabilityFact` and
 * `ReliabilityFault`.
 */
@Module({
  imports: [AuditModule, VerifiedPhonesModule, AccountDeletionHooksModule],
  controllers: [ReliabilityController, SellerReliabilityController],
  providers: [ReliabilityService, ReliabilityFacts, ReliabilityJob, { provide: RELIABILITY_CONFIG, useValue: { since: RELIABILITY_SINCE } satisfies ReliabilityConfig }],
})
export class ReliabilityModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly facts: ReliabilityFacts,
  ) {}

  onModuleInit(): void {
    this.hooks.register((tx, userId) => this.facts.forgetReader(tx, userId));
  }
}
