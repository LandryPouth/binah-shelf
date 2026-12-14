import { Module, type OnModuleInit } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../identity/public/index.js';
import { RequestPhotosModule } from '../listings/public/index.js';
import { NotificationsModule, NotificationsService } from '../notifications/public/index.js';
import { ReaderRequestsController } from './reader-requests.controller.js';
import { ReaderRequestsService } from './reader-requests.service.js';
import { RequestSweeps } from './request-sweeps.service.js';
import { SellerRequestsController } from './seller-requests.controller.js';
import { SellerRequestsService } from './seller-requests.service.js';

/**
 * Reader requests and shop answers (story 11-01). Uses `identity/public`, `shops/public` (the
 * caller's approved shop and its city), `catalog/public` (a book's offers in stock, story 11-04),
 * `notifications/public`, `listings/public` (a request's cover, 11-04; a shop's shelf history, 11-05), `audit/public` (« Signaler », 11-05), prisma and common (epic 11's `## Boundaries`). Registers what
 * `REQUEST_ANSWERED` and `REQUEST_FOUND` messages say, and its deletion hook.
 */
@Module({
  imports: [NotificationsModule, AccountDeletionHooksModule, RequestPhotosModule, AuditModule],
  controllers: [ReaderRequestsController, SellerRequestsController],
  providers: [ReaderRequestsService, SellerRequestsService, RequestSweeps],
})
export class RequestsModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly notifications: NotificationsService,
    private readonly readers: ReaderRequestsService,
    private readonly sellers: SellerRequestsService,
    private readonly sweeps: RequestSweeps,
  ) {}

  onModuleInit(): void {
    this.hooks.register((tx, userId) => this.readers.forgetReader(tx, userId));
    this.notifications.render('REQUEST_ANSWERED', (answerId, language) => this.sellers.answerMessage(answerId, language));
    this.notifications.render('REQUEST_FOUND', (requestId, language) => this.sweeps.foundMessage(requestId, language));
  }
}
