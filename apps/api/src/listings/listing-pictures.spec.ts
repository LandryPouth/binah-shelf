import { ApiError } from '../common/errors/api-error.js';
import { checkPictures } from './listing-photos.js';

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
    expect(refusal(() => checkPictures(true, 1, false))).toBeNull();
    expect(refusal(() => checkPictures(true, 0, true))).toBeNull();
    expect(refusal(() => checkPictures(true, 0, false))).toMatchObject({ code: 'PHOTO_REQUIRED' });
  });

  it('keeps a draft without any picture', () => {
    expect(refusal(() => checkPictures(false, 0, false))).toBeNull();
  });

  it('allows 6 in all: 6 photos, or 5 photos and the cover; refuses 6 photos and the cover', () => {
    expect(refusal(() => checkPictures(true, 6, false))).toBeNull();
    expect(refusal(() => checkPictures(true, 5, true))).toBeNull();
    expect(refusal(() => checkPictures(true, 6, true))).toEqual({
      code: 'VALIDATION_FAILED',
      message: '6 photos au plus, couverture comprise.',
      details: [{ field: 'photoUploadIds', rules: ['picturesWithCover'], limits: { max: 6 } }],
    });
    // A draft too: the form disables « Ajouter une photo » at the limit.
    expect(refusal(() => checkPictures(false, 6, true))).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('never strands a copy at 7 (6 photos, its kept cover found later): kept or fewer passes, more is refused (review P3)', () => {
    expect(refusal(() => checkPictures(true, 6, true, 7))).toBeNull();
    expect(refusal(() => checkPictures(true, 5, true, 7))).toBeNull();
    expect(refusal(() => checkPictures(true, 6, true, 6))).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(refusal(() => checkPictures(true, 7, true, 7))).toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});
