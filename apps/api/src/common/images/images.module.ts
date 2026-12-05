import { Module } from '@nestjs/common';
import { AssetStore, CloudinaryAssetStore, ImageHostUnavailable, noNetwork } from './cloudinary-client.js';
import { IMAGES_CONFIG, ImageHost } from './image-host.js';
import { type ImagesConfig, readImagesConfig } from './images.config.js';

/** Without configuration: nothing to call (ImageHost answers 503 before reaching it). */
class UnconfiguredAssetStore extends AssetStore {
  read(): Promise<never> {
    return Promise.reject(new ImageHostUnavailable());
  }
  destroy(): Promise<never> {
    return Promise.reject(new ImageHostUnavailable());
  }
}

/**
 * The asset store for `config`. In tests the real one never reaches the network (`noNetwork`):
 * a test that needs Cloudinary replaces `AssetStore` with a fake (story 04-03, criterion 9).
 */
export function createAssetStore(config: ImagesConfig | null, env: NodeJS.ProcessEnv = process.env): AssetStore {
  if (!config) return new UnconfiguredAssetStore();
  return new CloudinaryAssetStore(config, env.NODE_ENV === 'test' ? noNetwork : fetch);
}

/** Cloudinary for the listing photos, imported by `ListingsModule` only. Reads its config at boot (production refuses to start without it). */
@Module({
  providers: [
    { provide: IMAGES_CONFIG, useFactory: () => readImagesConfig() },
    { provide: AssetStore, useFactory: (config: ImagesConfig | null) => createAssetStore(config), inject: [IMAGES_CONFIG] },
    ImageHost,
  ],
  exports: [ImageHost],
})
export class ImagesModule {}
