import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';

export const payoutNumberNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'PAYOUT_NUMBER_NOT_FOUND', 'Numéro introuvable.');

export const payoutNumberStale = () => new ApiError(HttpStatus.CONFLICT, 'PAYOUT_NUMBER_STALE', 'Ce numéro n’en est plus à cette étape : rechargez la page.');

export const payoutNumberExpired = () => new ApiError(HttpStatus.CONFLICT, 'PAYOUT_NUMBER_EXPIRED', 'Cette vérification a expiré : saisissez à nouveau le numéro.');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A path id that is not a UUID names nothing. */
export function payoutNumberId(id: string): string {
  if (!UUID.test(id)) throw payoutNumberNotFound();
  return id.toLowerCase();
}
