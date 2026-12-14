import { ApiError } from '../common/errors/api-error.js';
import { checkPictures, pictureCount } from './listing-photos.js';

const refusal = (fn: () => void) => {
  try {
    fn();
  } catch (error) {
    return error instanceof ApiError ? { code: error.code, message: error.message, details: error.details } : error;
  }
  return null;
};

describe('checkPictures (story 15-01: between 1 and 6 pictures, a kept cover counting as one)', () => {
  it('publishes with one photo, or with the kept cover alone; refuses none', () => {
    expect(refusal(() => checkPictures(true, 1, 'NONE'))).toBeNull();
    expect(refusal(() => checkPictures(true, 0, 'FOUND'))).toBeNull();
    expect(refusal(() => checkPictures(true, 0, 'NONE'))).toMatchObject({ code: 'PHOTO_REQUIRED' });
  });

  it('keeps a draft without any picture', () => {
    expect(refusal(() => checkPictures(false, 0, 'NONE'))).toBeNull();
  });

  it('allows 6 in all: 6 photos, or 5 photos and the cover; refuses 6 photos and the cover', () => {
    expect(refusal(() => checkPictures(true, 6, 'NONE'))).toBeNull();
    expect(refusal(() => checkPictures(true, 5, 'FOUND'))).toBeNull();
    expect(refusal(() => checkPictures(true, 6, 'FOUND'))).toEqual({
      code: 'VALIDATION_FAILED',
      message: '6 photos au plus, couverture comprise.',
      details: [{ field: 'photoUploadIds', rules: ['picturesWithCover'], limits: { max: 6 } }],
    });
    // A draft too: the form disables « Ajouter une photo » at the limit.
    expect(refusal(() => checkPictures(false, 6, 'FOUND'))).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('never strands a copy at 7 (6 photos, its kept cover found later): kept or fewer passes, more is refused (review P3)', () => {
    expect(refusal(() => checkPictures(true, 6, 'FOUND', 7))).toBeNull();
    expect(refusal(() => checkPictures(true, 5, 'FOUND', 7))).toBeNull();
    expect(refusal(() => checkPictures(true, 6, 'FOUND', 6))).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(refusal(() => checkPictures(true, 7, 'FOUND', 7))).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('story 15-08: a kept cover still on its way counts toward the 6, never toward the 1 (criterion 8)', () => {
    expect(refusal(() => checkPictures(true, 0, 'PENDING'))).toMatchObject({ code: 'PHOTO_REQUIRED' });
    expect(refusal(() => checkPictures(true, 1, 'PENDING'))).toBeNull();
    expect(refusal(() => checkPictures(true, 5, 'PENDING'))).toBeNull();
    expect(refusal(() => checkPictures(true, 6, 'PENDING'))).toEqual({
      code: 'VALIDATION_FAILED',
      message: '6 photos au plus, couverture comprise.',
      details: [{ field: 'photoUploadIds', rules: ['picturesWithCover'], limits: { max: 6 } }],
    });
    expect(refusal(() => checkPictures(false, 6, 'PENDING'))).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('story 15-08: the pictures a copy counts toward the 6: its photos, plus a kept cover found or on its way', () => {
    expect(pictureCount(3, 'FOUND')).toBe(4);
    expect(pictureCount(3, 'PENDING')).toBe(4);
    expect(pictureCount(3, 'NONE')).toBe(3);
  });
});
