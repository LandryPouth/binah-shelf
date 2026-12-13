import { AssetStore, CloudinaryAssetStore } from './cloudinary-client.js';
import { createAssetStore } from './images.module.js';
import { readImagesConfig } from './images.config.js';

const CONFIG = {
  cloudName: 'binah-test',
  apiKey: '123456789012345',
  apiSecret: 'test-only-cloudinary-secret',
  preset: 'binah_shelf_listings',
  assetFolder: 'binah-shelf/listings',
  coverFolder: 'binah-shelf/covers',
};

describe('ImagesModule in tests', () => {
  it('tests use the fake client: the real store never reaches the network under NODE_ENV=test', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const store = createAssetStore(CONFIG, { NODE_ENV: 'test' });
      expect(store).toBeInstanceOf(CloudinaryAssetStore);
      await expect(store.read('binah-shelf/listings/x')).rejects.toThrow();
      await expect(store.destroy('binah-shelf/listings/x')).rejects.toThrow();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('the unit suite carries no Cloudinary variable, even with keys in apps/api/.env', () => {
    expect(process.env.NODE_ENV).toBe('test');
    expect(readImagesConfig(process.env)).toBeNull();
  });

  it('without configuration, nothing is called', async () => {
    const store = createAssetStore(null, { NODE_ENV: 'development' });
    expect(store).toBeInstanceOf(AssetStore);
    await expect(store.read('x')).rejects.toThrow();
  });
});
