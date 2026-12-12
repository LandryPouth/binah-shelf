/**
 * What other API modules may use from `cart` (boundaries of epic 07): for `orders`, the reader's
 * lines and the emptying of their cart inside the order's transaction (`CartService.linesIn`,
 * `emptyIn`), under the cart's lock (`lockCart`); the cart's shape, for the checkout's answer (`CartDto`, story 07-04). Everything else is internal.
 */
export { CartModule } from '../cart.module.js';
export { type CartLine, CartService } from '../cart.service.js';
export { CartDto } from '../cart.dto.js';
export { lockCart } from '../cart-lock.js';
