import { Module, type OnModuleInit } from '@nestjs/common';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../identity/public/index.js';
import { AdminIdeasController } from './admin-ideas.controller.js';
import { IdeasController } from './ideas.controller.js';
import { IdeasService } from './ideas.service.js';

/**
 * Help and ideas (epic 10, story 10-01). Uses only `identity/public`, prisma and common
 * (`support-boundaries`); others use only `support/public` (`support-public-only`). Owns `Idea`.
 */
@Module({
  imports: [AccountDeletionHooksModule],
  controllers: [IdeasController, AdminIdeasController],
  providers: [IdeasService],
})
export class SupportModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly ideas: IdeasService,
  ) {}

  /** A deleted account is anonymised (02-06): its ideas stay, without author. */
  onModuleInit(): void {
    this.hooks.register((tx, userId) => this.ideas.forgetAuthor(tx, userId));
  }
}
