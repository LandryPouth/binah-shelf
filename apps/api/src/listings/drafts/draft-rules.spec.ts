import type { CoverCount } from '../listing-photos.js';
import { draftFieldErrors, EMPTY_DRAFT, missingFor, picturesBefore, type DraftContent } from './draft-rules.js';

const PHOTO = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const complete = (patch: Partial<DraftContent> = {}): DraftContent => ({
  ...EMPTY_DRAFT,
  book: { title: 'Ville cruelle', author: 'Eza Boto' },
  copy: { condition: 'GOOD', priceXaf: 2500 },
  photoUploadIds: [PHOTO(1)],
  ...patch,
});
const missing = (draft: DraftContent, cover: CoverCount = 'NONE') => missingFor(draft, draftFieldErrors(draft), cover);

describe('missingFor (story 15-06: what a draft still lacks, one list for every answer)', () => {
  it('an empty draft lacks its title, author, condition, price and pictures, in that order', () => {
    expect(missing(EMPTY_DRAFT)).toEqual(['TITLE', 'AUTHOR', 'CONDITION', 'PRICE', 'PICTURES']);
  });

  it('a complete draft lacks nothing; blank text is as missing as none', () => {
    expect(missing(complete())).toEqual([]);
    expect(missing(complete({ book: { title: '   ', author: 'Eza Boto' } }))).toEqual(['TITLE']);
  });

  it('pictures: between 1 and 6, a kept FOUND cover counting as one (15-01)', () => {
    const six = Array.from({ length: 6 }, (_, n) => PHOTO(n + 1));
    expect(missing(complete({ photoUploadIds: [] }))).toEqual(['PICTURES']);
    expect(missing(complete({ photoUploadIds: [], useEditionCover: true }), 'FOUND')).toEqual([]);
    // Kept but no cover found: it does not count.
    expect(missing(complete({ photoUploadIds: [], useEditionCover: true }), 'KEPT')).toEqual(['PICTURES']);
    expect(missing(complete({ photoUploadIds: six }))).toEqual([]);
    expect(missing(complete({ photoUploadIds: six, useEditionCover: true }), 'FOUND')).toEqual(['PICTURES']);
    // Story 15-08 review round 2 P3: a kept cover not found yet takes one of the 6 places, as the publish counts it.
    expect(missing(complete({ photoUploadIds: six, useEditionCover: true }), 'KEPT')).toEqual(['PICTURES']);
    expect(missing(complete({ photoUploadIds: six, useEditionCover: false }), 'KEPT')).toEqual([]);
  });

  it('a copy already past 6 lacks no picture while its count does not grow, as the publication counts it', () => {
    const six = Array.from({ length: 6 }, (_, n) => PHOTO(n + 1));
    const seven = complete({ photoUploadIds: six, useEditionCover: true });
    expect(missingFor(seven, [], 'KEPT', 7)).toEqual([]);
    expect(missingFor(seven, [], 'FOUND', 7)).toEqual([]);
    expect(missingFor(seven, [], 'KEPT', 6)).toEqual(['PICTURES']);
    expect(missingFor({ ...seven, tableOfContentsUploadId: PHOTO(9) }, [], 'KEPT', 7)).toEqual(['PICTURES']);
    // The minimum stays: a count before never lets a copy lose its last picture.
    expect(missingFor(complete({ photoUploadIds: [] }), [], 'NONE', 7)).toEqual(['PICTURES']);
  });

  it('the table of contents (11-05) counts among the 6 pictures, never as the photo a public copy needs', () => {
    const toc = PHOTO(9);
    expect(missing(complete({ photoUploadIds: [], tableOfContentsUploadId: toc }))).toEqual(['PICTURES']);
    expect(missing(complete({ photoUploadIds: [PHOTO(1)], tableOfContentsUploadId: toc }))).toEqual([]);
    const five = Array.from({ length: 5 }, (_, n) => PHOTO(n + 1));
    expect(missing(complete({ photoUploadIds: five, tableOfContentsUploadId: toc }))).toEqual([]);
    expect(missing(complete({ photoUploadIds: five, useEditionCover: true, tableOfContentsUploadId: toc }), 'FOUND')).toEqual(['PICTURES']);
  });

  it('a contact detail is kept in the draft, named under its field, and blocks publishing', () => {
    const draft = complete({ copy: { condition: 'GOOD', priceXaf: 2500, description: 'Appelez le 699 12 34 56' } });
    expect(draftFieldErrors(draft)).toEqual([expect.objectContaining({ field: 'description', rules: ['TEXT_CONTAINS_PHONE'] })]);
    expect(missing(draft)).toEqual(['CONTACT_IN_TEXT']);
  });

  it('a field out of its bounds stays with its error, and the draft is not ready', () => {
    const draft = complete({ book: { title: 'T'.repeat(300), author: 'Eza Boto' } });
    expect(draftFieldErrors(draft)).toEqual([expect.objectContaining({ field: 'book.title', limits: expect.objectContaining({ max: 200 }) })]);
    expect(missing(draft)).toEqual(['INVALID_FIELDS']);
    expect(draftFieldErrors(complete({ copy: { condition: 'GOOD', priceXaf: 50 } }))).toEqual([expect.objectContaining({ field: 'priceXaf' })]);
  });

  it('the description stays optional whatever the condition (owner, 04-07)', () => {
    expect(missing(complete({ copy: { condition: 'ACCEPTABLE', priceXaf: 2500 } }))).toEqual([]);
  });
});

describe('picturesBefore (the copy of a change draft is read only when it can matter)', () => {
  const photos = (count: number) => complete({ photoUploadIds: Array.from({ length: count }, (_, n) => PHOTO(n + 1)) });

  it('6 pictures or fewer: nothing looked up', async () => {
    const lookUp = vi.fn(async () => 7);
    expect(await picturesBefore(photos(6), 'NONE', lookUp)).toBe(0);
    expect(await picturesBefore({ ...photos(5), useEditionCover: true }, 'KEPT', lookUp)).toBe(0);
    expect(lookUp).not.toHaveBeenCalled();
  });

  it('past 6, the cover and the table of contents counted: the copy is read', async () => {
    const lookUp = vi.fn(async () => 7);
    expect(await picturesBefore({ ...photos(6), useEditionCover: true }, 'KEPT', lookUp)).toBe(7);
    expect(await picturesBefore({ ...photos(6), tableOfContentsUploadId: PHOTO(9) }, 'NONE', lookUp)).toBe(7);
    expect(lookUp).toHaveBeenCalledTimes(2);
  });
});
