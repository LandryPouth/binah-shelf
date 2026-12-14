import { HttpStatus } from '@nestjs/common';
import { ApiError } from './api-error.js';

/**
 * Every seller write on a copy the owner removed (story 10-04: edit, publish, withdraw, delete,
 * photos, stock movement, stock threshold): 409, nothing changes. Only the owner restores it.
 * One definition for `listings` and `inventory`, which may not import each other (review 10-04
 * round 1).
 */
export const listingRemoved = () =>
  new ApiError(HttpStatus.CONFLICT, 'LISTING_REMOVED', 'Binah Shelf a retiré ce livre de la vente : il ne peut plus être modifié. Contactez-nous pour en savoir plus.');
