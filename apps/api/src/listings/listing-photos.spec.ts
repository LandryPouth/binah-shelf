import { ApiError } from '../common/errors/api-error.js';
import { mainChoice, mainPhotoUrl } from './listing-photos.js';

describe('the main photo choice (story 15-02)', () => {
  const ids = ['a', 'b', 'c'];

  it('a chosen photo among the photos is the choice', () => {
    expect(mainChoice(ids, 'b')).toBe('b');
    expect(mainChoice(ids, 'b', 'c')).toBe('b');
  });

  it('a chosen photo not among them: 400 MAIN_PHOTO_NOT_IN_PHOTOS', () => {
    for (const run of [() => mainChoice(ids, 'z'), () => mainChoice([], 'a')])
      expect(run).toThrow(
        expect.objectContaining({
          code: 'MAIN_PHOTO_NOT_IN_PHOTOS',
          status: 400,
        }) as unknown as ApiError,
      );
  });

  it('null clears the choice', () => {
    expect(mainChoice(ids, null, 'b')).toBeNull();
  });

  it('left out: the current choice stays while its photo stays, cleared once removed, never handed to another', () => {
    expect(mainChoice(['c', 'b', 'a'], undefined, 'b')).toBe('b');
    expect(mainChoice(['a', 'c'], undefined, 'b')).toBeNull();
    expect(mainChoice(ids, undefined)).toBeNull();
  });

  it('the main URL: the chosen photo, else the first, else none', () => {
    const photos = [
      { uploadId: 'a', url: 'A' },
      { uploadId: 'b', url: 'B' },
    ];
    expect(mainPhotoUrl(photos, 'b')).toBe('B');
    expect(mainPhotoUrl(photos, null)).toBe('A');
    expect(mainPhotoUrl([], null)).toBeNull();
  });

  it('the main URL never falls back on the table of contents (story 11-05), unless picked', () => {
    const photos = [
      { uploadId: 'a', url: 'A' },
      { uploadId: 'toc', url: 'TOC' },
    ];
    expect(mainPhotoUrl(photos, null, 'toc')).toBe('A');
    expect(mainPhotoUrl([{ uploadId: 'toc', url: 'TOC' }], null, 'toc')).toBeNull();
    expect(mainPhotoUrl([{ uploadId: 'toc', url: 'TOC' }], 'toc', 'toc')).toBe('TOC');
  });
});
