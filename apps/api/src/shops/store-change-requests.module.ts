import { Module, type OnModuleInit } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../identity/public/index.js';
import { StoreChangeRequestsService } from './store-change-requests.service.js';

/**
 * « Ma vitrine » and its change requests (story 03-07), imported by `SellerModule` (the seller's
 * side) and `AdminModule` (the guichet's). No controller here: each space holds its own routes
 * under its own `@Roles` (roles-coverage.spec.ts).
 */
@Module({
  imports: [AuditModule, AccountDeletionHooksModule],
  providers: [StoreChangeRequestsService],
  exports: [StoreChangeRequestsService],
})
export class StoreChangeRequestsModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly changes: StoreChangeRequestsService,
  ) {}

  /** A deleted account's pending change request is cancelled in the deletion's transaction. */
  onModuleInit(): void {
    this.hooks.register((tx, userId) => this.changes.forgetOwner(tx, userId));
  }
}
