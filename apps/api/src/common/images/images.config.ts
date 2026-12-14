import { isDevelopmentLike } from '../mail/dev-mail-sender.js';

/** The five variables of the photo uploads (story 04-03), all or none. */
export const CLOUDINARY_VARIABLES = [
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
  'CLOUDINARY_LISTING_PRESET',
  'CLOUDINARY_FOLDER',
] as const;

/** The shapes the delivery URL and the signed parameters rely on (CHECK Listing_photoUrl_allowed's charset). */
const CLOUD_NAME = /^[a-z0-9_-]{1,64}$/;
const PRESET = /^[A-Za-z0-9_-]{1,64}$/;
const FOLDER = /^[A-Za-z0-9_-]{1,40}(\/[A-Za-z0-9_-]{1,40}){0,3}$/;

export interface ImagesConfig {
  cloudName: string;
  apiKey: string;
  /** Never leaves the API: not in an answer, a log or an error message. */
  apiSecret: string;
  /** The signed upload preset (formats, incoming 2000 px limit, tags). */
  preset: string;
  /** Where every listing photo lives: `<CLOUDINARY_FOLDER>/listings`. */
  assetFolder: string;
  /** Where every edition cover lives (story 15-01): `<CLOUDINARY_FOLDER>/covers`. */
  coverFolder: string;
}

/**
 * The photo uploads' configuration, or null when none is set in development and tests (the
 * routes then answer 503 `IMAGES_NOT_CONFIGURED`; there is no dev transport, decided by the human
 * on 02/12/2026); so does the cloud's name alone there. Production without all five refuses to
 * start, and so does any other partial or malformed configuration anywhere: it is a typo, not a
 * choice. Error messages name variables, never values.
 */
export function readImagesConfig(env: NodeJS.ProcessEnv = process.env): ImagesConfig | null {
  const values = CLOUDINARY_VARIABLES.map((name) => env[name]?.trim() ?? '');
  const missing = CLOUDINARY_VARIABLES.filter((_, i) => !values[i]);
  // The cloud's name alone is what the reader's photo allow-list reads (`allowedPhotoUrl`); an
  // older development .env may hold only it: photos are then unavailable, not a refused start.
  const nameOnly = missing.length === CLOUDINARY_VARIABLES.length - 1 && !missing.includes('CLOUDINARY_CLOUD_NAME');
  if (missing.length === CLOUDINARY_VARIABLES.length || nameOnly) {
    if (isDevelopmentLike(env)) return null;
    throw new Error(`${CLOUDINARY_VARIABLES.join(', ')} are missing: set them in the API environment (listing photos need them outside development)`);
  }
  if (missing.length > 0) throw new Error(`Cloudinary is half configured: ${missing.join(', ')} missing in the API environment`);
  const [cloudName, apiKey, apiSecret, preset, folder] = values as [string, string, string, string, string];
  const malformed = [
    !CLOUD_NAME.test(cloudName) && 'CLOUDINARY_CLOUD_NAME',
    !PRESET.test(preset) && 'CLOUDINARY_LISTING_PRESET',
    !FOLDER.test(folder) && 'CLOUDINARY_FOLDER',
  ].filter(Boolean);
  if (malformed.length) throw new Error(`Cloudinary configuration malformed: ${malformed.join(', ')} (letters, digits, - and _ only; folder parts separated by /)`);
  return { cloudName, apiKey, apiSecret, preset, assetFolder: `${folder}/listings`, coverFolder: `${folder}/covers` };
}
