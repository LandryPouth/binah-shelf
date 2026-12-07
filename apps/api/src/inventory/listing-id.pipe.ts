import { HttpStatus, ParseUUIDPipe } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';

/** The `:id` of a seller's copy: one that is not a UUID names no copy (404, as an unknown or another shop's). */
export const listingIdPipe = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'LISTING_NOT_FOUND', 'Ce livre est introuvable dans votre boutique.'),
});
