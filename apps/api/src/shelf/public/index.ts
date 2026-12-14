/**
 * What other API modules may use from `shelf` (epic 11's `## Boundaries`, story 11-06): the module,
 * and the reader's shelf in brief for the connected home (story 11-07): how many copies they keep
 * and their drops not seen yet (`ShelfService.summary`). Everything else is internal.
 */
export { ShelfModule } from '../shelf.module.js';
export { ShelfService } from '../shelf.service.js';
export { type ShelfDropDto } from '../shelf.dto.js';
