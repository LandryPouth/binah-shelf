/**
 * What other API modules (and the tests) may use from `listings` (boundaries of epic 04): the
 * daily photo cleanup's job (story 04-03), as `identity/public` exposes its session cleanup; for
 * `admin`, the copies of a proposed reference, moved by a merge or set back to draft by a refusal
 * inside the admin's transaction (story 04-05). Everything else is internal.
 */
export { copiesOfEdition, copiesOfEditions, type DecidedCopy, type DeskCopy, DESK_THUMBNAILS_MAX, draftCopies, moveCopies } from '../listing-moves.js';
export { PHOTO_CLEANUP_JOB, PhotoCleanup } from '../photo-cleanup.service.js';
