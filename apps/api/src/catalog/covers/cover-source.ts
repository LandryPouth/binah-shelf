/**
 * Where an edition's cover is looked up (story 15-01): a port, so no test reaches the network
 * (the e2e tests and the unit tests use a fake; `OpenLibraryCovers` is the only adapter).
 */

/** The owner's threshold (13/12): a cover narrower or shorter than this is no cover. */
export const COVER_MIN_WIDTH = 250;
export const COVER_MIN_HEIGHT = 400;
/** A body shorter than this is no image worth showing. */
export const COVER_MIN_BYTES = 1024;

/** A valid cover found: where the image is (for Cloudinary to copy it), the source's id, its size. */
export type FoundCover = { imageUrl: string; sourceId: string; width: number; height: number };

/** The source could not answer (timeout, network, server error): « unknown, try later », never « no cover ». */
export class CoverSourceUnavailable extends Error {
  override readonly name = 'CoverSourceUnavailable';
  constructor(reason: string) {
    super(`Cover source unavailable: ${reason}`);
  }
}

export abstract class CoverSource {
  /** Whether it may be asked at all; false: `find` answers null and calls nothing. */
  abstract readonly configured: boolean;
  /**
   * The valid cover of the ISBN-13 `isbn13`, or null when there is none (or none valid).
   * Throws `CoverSourceUnavailable` when the source cannot answer, and an Error for an ISBN that
   * is not a valid ISBN-13 (never sent).
   */
  abstract find(isbn13: string): Promise<FoundCover | null>;
}
