/**
 * What other API modules may use from `listings` (boundaries of epic 04): for `admin`, the copies
 * of a proposed reference, moved by a merge or set back to draft by a refusal inside the admin's
 * transaction (story 04-05). Everything else is internal.
 */
export { copiesOfEditions, type DeskCopy, DESK_THUMBNAILS_MAX, draftCopies, moveCopies } from '../listing-moves.js';
