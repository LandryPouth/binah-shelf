import { Module, type OnModuleInit } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { CatalogModule } from '../catalog/public/index.js';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../identity/public/index.js';
import { CopyPublishedHooks, CopyPublishedHooksModule, RequestPhotosModule, TitlesSeparatedHooks, TitlesSeparatedHooksModule } from '../listings/public/index.js';
import { NotificationsModule, NotificationsService } from '../notifications/public/index.js';
import { afterTitlesSeparated } from './answers-of-book.js';
import { ReaderRequestsController } from './reader-requests.controller.js';
import { ReaderRequestsService } from './reader-requests.service.js';
import { RequestSweeps } from './request-sweeps.service.js';
import { SellerRequestsController } from './seller-requests.controller.js';
import { SellerRequestsService } from './seller-requests.service.js';

/**
 * Reader requests and shop answers (story 11-01). Uses `identity/public`, `shops/public` (the
 * caller's approved shop and its city), `catalog/public` (a book's offers in stock, story 11-04),
 * `notifications/public`, `listings/public` (a request's cover, 11-04; a shop's shelf history, 11-05; the studio's publish hook, 11-09), `audit/public` (« Signaler », 11-05), `catalog/public`'s copies (the answers' copies, 11-09), prisma and common (epic 11's `## Boundaries`). Registers what
 * `REQUEST_ANSWERED` and `REQUEST_FOUND` messages say, its deletion hook, and (11-09) the studio's publish hook and what the studio shows of a request.
 */
@Module({
  imports: [NotificationsModule, AccountDeletionHooksModule, RequestPhotosModule, AuditModule, CatalogModule, CopyPublishedHooksModule, TitlesSeparatedHooksModule],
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
    private readonly published: CopyPublishedHooks,
    private readonly separated: TitlesSeparatedHooks,
  ) {}

  onModuleInit(): void {
    this.hooks.register((tx, userId) => this.readers.forgetReader(tx, userId));
    // Story 11-09: a copy published from a draft « Je l'ai » opened answers its request; the studio names that request.
    this.published.register((tx, copy) => this.sellers.answerWithCopy(tx, copy));
    // Story 15-12: two titles the admin separates open again the requests only the other title's copies had found.
    this.separated.register((tx, bookIds) => afterTitlesSeparated(tx, bookIds));
    this.published.describeWith((tx, requestId, storeId, draft) => this.sellers.describeForDraft(tx, requestId, storeId, draft));
    this.notifications.render('REQUEST_ANSWERED', (answerId, language) => this.sellers.answerMessage(answerId, language));
    this.notifications.render('REQUEST_FOUND', (requestId, language) => this.sweeps.foundMessage(requestId, language));
  }
}
