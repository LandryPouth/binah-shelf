import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ApiError } from '../errors/api-error.js';
import { AssetStore, type AssetReport, type ImageType } from './cloudinary-client.js';
import { deliveryUrl, responseSignatureValid, signParams } from './cloudinary-signer.js';
import type { ImagesConfig } from './images.config.js';

/** The configuration's token: `ImagesConfig`, or null when photos are not configured (development, tests). */
export const IMAGES_CONFIG = Symbol('IMAGES_CONFIG');

/**
 * What the browser posts to Cloudinary with the file, every value chosen and signed by the API
 * (the browser chooses nothing). The secret is not here; the signature covers `asset_folder`,
 * `public_id`, `timestamp` and `upload_preset`. Cloudinary accepts it for one hour.
 */
export interface UploadTicket {
  uploadUrl: string;
  cloudName: string;
  apiKey: string;
  timestamp: number;
  uploadPreset: string;
  assetFolder: string;
  /** The name the API chose; Cloudinary stores it under `assetFolder` (the preset prefixes it). */
  publicId: string;
  signature: string;
}

export const imagesNotConfigured = () =>
  new ApiError(HttpStatus.SERVICE_UNAVAILABLE, 'IMAGES_NOT_CONFIGURED', 'Les photos sont indisponibles pour le moment.');

/**
 * Cloudinary for the listing photos (story 04-03): signs an upload, verifies Cloudinary's signed
 * answer, reads its report of an asset, destroys one, builds a delivery URL. The only holder of
 * `CLOUDINARY_API_SECRET`; used by the listings module only (dependency-cruiser).
 */
@Injectable()
export class ImageHost {
  constructor(
    @Inject(IMAGES_CONFIG) private readonly config: ImagesConfig | null,
    private readonly assets: AssetStore,
  ) {}

  /** Whether photos can be sent at all; without it every photo route answers 503 `IMAGES_NOT_CONFIGURED`. */
  get available(): boolean {
    return this.config !== null;
  }

  private need(): ImagesConfig {
    if (!this.config) throw imagesNotConfigured();
    return this.config;
  }

  /** The full public id an upload named `name` is stored under: `<CLOUDINARY_FOLDER>/listings/<name>`. */
  publicIdFor(name: string): string {
    return `${this.need().assetFolder}/${name}`;
  }

  signUpload(name: string, now = Date.now()): UploadTicket {
    const config = this.need();
    const params = { asset_folder: config.assetFolder, public_id: name, timestamp: Math.floor(now / 1000), upload_preset: config.preset };
    return {
      uploadUrl: `https://api.cloudinary.com/v1_1/${config.cloudName}/image/upload`,
      cloudName: config.cloudName,
      apiKey: config.apiKey,
      timestamp: params.timestamp,
      uploadPreset: config.preset,
      assetFolder: config.assetFolder,
      publicId: name,
      signature: signParams(params, config.apiSecret),
    };
  }

  /** Whether `signature` is Cloudinary's answer for `publicId` at `version`. */
  verify(publicId: string, version: number, signature: string): boolean {
    return responseSignatureValid(publicId, version, signature, this.need().apiSecret);
  }

  /** Whether Cloudinary's report puts the asset in the listings' folder. */
  inFolder(report: AssetReport): boolean {
    return report.assetFolder === this.need().assetFolder;
  }

  read(publicId: string): Promise<AssetReport | null> {
    this.need();
    return this.assets.read(publicId);
  }

  destroy(publicId: string): Promise<void> {
    this.need();
    return this.assets.destroy(publicId);
  }

  /**
   * Stores the edition cover `bytes` (story 15-01; already read and checked by the API) at
   * `<CLOUDINARY_FOLDER>/covers/<isbn13>`, once, within `timeoutMs`, and answers Cloudinary's report of it.
   */
  copyCover(bytes: Buffer, type: ImageType, isbn13: string, timeoutMs?: number): Promise<AssetReport> {
    const config = this.need();
    return this.assets.uploadImage(bytes, type, `${config.coverFolder}/${isbn13}`, config.coverFolder, timeoutMs);
  }

  url(publicId: string, version: number): string {
    return deliveryUrl(this.need().cloudName, publicId, version);
  }
}
