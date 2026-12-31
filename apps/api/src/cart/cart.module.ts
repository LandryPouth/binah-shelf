import { Module, type OnModuleInit } from '@nestjs/common';
import { CatalogModule } from '../catalog/public/index.js';
import { AccountDeletionHooks, AccountDeletionHooksModule } from '../identity/public/index.js';
import { PricingModule } from '../pricing/public/index.js';
import { CartController } from './cart.controller.js';
import { CartService } from './cart.service.js';

/**
 * The reader's one-shop cart (story 07-01). Uses only `identity/public`, `catalog/public`,
 * `pricing/public` (story 08-03), prisma and common (epic 07's `## Boundaries`); the only writer of `Cart` and `CartItem`. `orders` reads
 * and empties it through `cart/public`.
 */
@Module({
  imports: [CatalogModule, AccountDeletionHooksModule, PricingModule],
  controllers: [CartController],
  providers: [CartService],
  exports: [CartService],
})
export class CartModule implements OnModuleInit {
  constructor(
    private readonly hooks: AccountDeletionHooks,
    private readonly cart: CartService,
  ) {}

  /** A deleted account is anonymised, never removed (02-06): its cart goes with the deletion. */
  onModuleInit(): void {
    this.hooks.register((tx, userId) => this.cart.forgetReader(tx, userId));
  }
}
