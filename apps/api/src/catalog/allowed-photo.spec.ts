import { allowedPhotoUrl } from './search.service.js';

const dev = { CLOUDINARY_CLOUD_NAME: 'binah', NODE_ENV: 'development' };
const production = { CLOUDINARY_CLOUD_NAME: 'binah', NODE_ENV: 'production' };

describe('allowedPhotoUrl', () => {
  it('keeps an uploaded image of our cloud, and a seed file in development', () => {
    const ours = 'https://res.cloudinary.com/binah/image/upload/v1/binah-shelf/w_400,h_600/x.jpg';
    expect(allowedPhotoUrl(ours, dev)).toBe(ours);
    expect(allowedPhotoUrl(ours, production)).toBe(ours);
    expect(allowedPhotoUrl('/seed/listings/old-book-coffee.webp', dev)).toBe('/seed/listings/old-book-coffee.webp');
    expect(allowedPhotoUrl('/seed/listings/old-book-coffee.webp', { NODE_ENV: 'test' })).toBe('/seed/listings/old-book-coffee.webp');
  });

  it('drops a seed file outside development: a stock photo is never shown as a seller’s copy', () => {
    expect(allowedPhotoUrl('/seed/listings/old-book-coffee.webp', production)).toBeNull();
    expect(allowedPhotoUrl('/seed/listings/old-book-coffee.webp', {})).toBeNull();
  });

  it('drops another cloud, and every cloud when ours is not configured', () => {
    expect(allowedPhotoUrl('https://res.cloudinary.com/evil/image/upload/v1/x.jpg', dev)).toBeNull();
    expect(allowedPhotoUrl('https://res.cloudinary.com/binah/image/upload/v1/x.jpg', { NODE_ENV: 'production' })).toBeNull();
  });

  it('drops anything else, so no other host or path reaches a reader', () => {
    for (const value of [
      'https://tracker.example/p.gif',
      '//evil.example/x.jpg',
      'http://res.cloudinary.com/binah/image/upload/x.jpg',
      'https://res.cloudinary.com.evil.example/binah/image/upload/x.jpg',
      'https://res.cloudinary.com/binah/image/fetch/https://t.example/p.gif',
      'https://res.cloudinary.com/binah/image/upload/l_fetch:aHR0cHM6Ly90LmV4YW1wbGU/x.jpg',
      'https://res.cloudinary.com/binah/image/upload/x.jpg?t=1',
      'https://res.cloudinary.com/binah/image/upload/../../evil/image/fetch/x',
      `https://res.cloudinary.com/binah/image/upload/${'a'.repeat(500)}.jpg`,
      '/seed/listings/../../api/v1/auth/logout',
      '/seed/listings/x.jpg',
      '/seed/listings/x.webp onerror=1',
      'javascript:alert(1)',
    ]) {
      expect(allowedPhotoUrl(value, dev), value).toBeNull();
    }
    expect(allowedPhotoUrl(null, dev)).toBeNull();
  });
});
