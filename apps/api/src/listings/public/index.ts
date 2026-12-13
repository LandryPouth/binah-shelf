/**
 * What other API modules (and the tests) may use from `listings` (boundaries of epic 04): the
 * daily photo cleanup's job (story 04-03), as `identity/public` exposes its session cleanup;
 * the seller's own shelf notes of its copies, for the parcel's page of `orders` (story 07-07);
 * a request's cover, taken by `requests` in its post's transaction (story 11-04).
 * Everything else is internal.
 */
export { PHOTO_CLEANUP_JOB, PhotoCleanup } from '../photo-cleanup.service.js';
export { shelfRefsOf } from '../shelf-refs.js';
export { RequestPhotos, RequestPhotosModule } from '../request-photos.js';
