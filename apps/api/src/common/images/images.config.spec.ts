import { readImagesConfig } from './images.config.js';

const CLOUDINARY = {
  CLOUDINARY_CLOUD_NAME: 'binah-test',
  CLOUDINARY_API_KEY: '123456789012345',
  CLOUDINARY_API_SECRET: 'test-only-cloudinary-secret',
  CLOUDINARY_LISTING_PRESET: 'binah_shelf_listings',
  CLOUDINARY_FOLDER: 'binah-shelf',
};

function thrown(run: () => unknown): Error | undefined {
  try {
    run();
  } catch (error) {
    return error as Error;
  }
  return undefined;
}

describe('readImagesConfig', () => {
  it('reads the five variables; the listings live in <CLOUDINARY_FOLDER>/listings', () => {
    expect(readImagesConfig({ NODE_ENV: 'production', ...CLOUDINARY })).toEqual({
      cloudName: 'binah-test',
      apiKey: '123456789012345',
      apiSecret: 'test-only-cloudinary-secret',
      preset: 'binah_shelf_listings',
      assetFolder: 'binah-shelf/listings',
      coverFolder: 'binah-shelf/covers',
    });
  });

  it('none in development and tests: photos are unavailable, no dev transport', () => {
    expect(readImagesConfig({ NODE_ENV: 'development' })).toBeNull();
    expect(readImagesConfig({ NODE_ENV: 'test', CLOUDINARY_API_SECRET: ' ' })).toBeNull();
  });

  it('the cloud’s name alone (the readers’ allow-list) is « unavailable » in development and tests, refused in production', () => {
    for (const NODE_ENV of ['development', 'test']) expect(readImagesConfig({ NODE_ENV, CLOUDINARY_CLOUD_NAME: 'binah-test' })).toBeNull();
    expect(thrown(() => readImagesConfig({ NODE_ENV: 'production', CLOUDINARY_CLOUD_NAME: 'binah-test' }))?.message).toMatch(
      /CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, CLOUDINARY_LISTING_PRESET, CLOUDINARY_FOLDER/,
    );
    // Any other part alone stays a typo, refused everywhere.
    expect(() => readImagesConfig({ NODE_ENV: 'development', CLOUDINARY_API_SECRET: 'x' })).toThrow(/half configured/);
  });

  it('production refuses to start without them, naming every variable', () => {
    for (const env of [{ NODE_ENV: 'production' }, {}]) {
      expect(thrown(() => readImagesConfig(env))?.message).toMatch(
        /CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, CLOUDINARY_LISTING_PRESET, CLOUDINARY_FOLDER/,
      );
    }
  });

  it('a partial configuration is refused everywhere, naming what is missing, never a value', () => {
    const { CLOUDINARY_LISTING_PRESET: _omitted, ...partial } = CLOUDINARY;
    for (const NODE_ENV of ['development', 'test', 'production']) {
      const error = thrown(() => readImagesConfig({ NODE_ENV, ...partial }));
      expect(error?.message).toMatch(/half configured: CLOUDINARY_LISTING_PRESET/);
      expect(error?.message).not.toMatch(/test-only-cloudinary-secret|123456789012345|binah-test/);
    }
  });

  it('refuses a cloud, preset or folder the delivery URL could not carry', () => {
    for (const [name, value] of [
      ['CLOUDINARY_CLOUD_NAME', 'Binah Test'],
      ['CLOUDINARY_CLOUD_NAME', 'evil.example/x'],
      ['CLOUDINARY_LISTING_PRESET', 'preset&folder=x'],
      ['CLOUDINARY_FOLDER', '../other'],
      ['CLOUDINARY_FOLDER', 'binah-shelf/'],
      ['CLOUDINARY_FOLDER', 'a b'],
    ] as const) {
      const error = thrown(() => readImagesConfig({ NODE_ENV: 'development', ...CLOUDINARY, [name]: value }));
      expect(error?.message, `${name}=${value}`).toMatch(new RegExp(`malformed: ${name}`));
      expect(error?.message).not.toContain(value);
    }
  });
});
