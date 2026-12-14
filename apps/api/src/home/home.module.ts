import { Module, type OnModuleInit } from '@nestjs/common';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../identity/public/index.js';
import { ShelfModule } from '../shelf/public/index.js';
import { ConnectedHomeController } from './connected-home.controller.js';
import { ConnectedHomeService } from './connected-home.service.js';
import { ReaderSignals } from './reader-signals.service.js';

/**
 * The connected home (story 11-07, epic 11's `## Boundaries`): the signed-in reader's home, their
 * tastes and the books they opened. Reads other modules through their `public` seams only; owns
 * `ReaderTaste`, `ProductView` and `ReaderWeekPicks`, removed with the account by its deletion hook.
 */
@Module({
  imports: [AccountDeletionHooksModule, ShelfModule],
  controllers: [ConnectedHomeController],
  providers: [ConnectedHomeService, ReaderSignals],
})
export class HomeModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly signals: ReaderSignals,
  ) {}

  onModuleInit(): void {
    this.hooks.register((tx, userId) => this.signals.forgetReader(tx, userId));
  }
}
