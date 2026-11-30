import { allowedPhotoUrl } from './search.service.js';

describe('allowedPhotoUrl', () => {
  it('keeps a photo from the image host or the seed files', () => {
    expect(allowedPhotoUrl('https://res.cloudinary.com/binah/image/upload/v1/x.jpg')).toBe('https://res.cloudinary.com/binah/image/upload/v1/x.jpg');
    expect(allowedPhotoUrl('/seed/listings/old-book-coffee.webp')).toBe('/seed/listings/old-book-coffee.webp');
  });

  it('drops anything else, so no other host reaches a reader', () => {
    for (const value of ['https://tracker.example/p.gif', '//evil.example/x.jpg', 'http://res.cloudinary.com/x.jpg', 'https://res.cloudinary.com.evil.example/x', '/seed/listings/x.jpg onerror=1', 'javascript:alert(1)']) {
      expect(allowedPhotoUrl(value)).toBeNull();
    }
    expect(allowedPhotoUrl(null)).toBeNull();
  });
});
