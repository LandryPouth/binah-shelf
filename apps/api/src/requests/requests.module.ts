import { Module, type OnModuleInit } from '@nestjs/common';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../identity/public/index.js';
import { NotificationsModule, NotificationsService } from '../notifications/public/index.js';
import { ReaderRequestsController } from './reader-requests.controller.js';
import { ReaderRequestsService } from './reader-requests.service.js';
import { SellerRequestsController } from './seller-requests.controller.js';
import { SellerRequestsService } from './seller-requests.service.js';

/**
 * Reader requests and shop answers (story 11-01). Uses `identity/public`, `shops/public` (the
 * caller's approved shop and its city), `notifications/public`, prisma and common (epic 11's
 * `## Boundaries`). Registers what a `REQUEST_ANSWERED` message says, and its deletion hook.
 */
@Module({
  imports: [NotificationsModule, AccountDeletionHooksModule],
  controllers: [ReaderRequestsController, SellerRequestsController],
  providers: [ReaderRequestsService, SellerRequestsService],
})
export class RequestsModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly notifications: NotificationsService,
    private readonly readers: ReaderRequestsService,
    private readonly sellers: SellerRequestsService,
  ) {}

  onModuleInit(): void {
    this.hooks.register((tx, userId) => this.readers.forgetReader(tx, userId));
    this.notifications.render('REQUEST_ANSWERED', (answerId, language) => this.sellers.answerMessage(answerId, language));
  }
}
