import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, Matches, Max, Min } from 'class-validator';
import { PHOTO_BYTES_MAX, PHOTO_FORMATS } from './listing-rules.js';

/**
 * What the browser posts to Cloudinary's `uploadUrl` with the file (story 04-03): `file`, then
 * `api_key`, `timestamp`, `upload_preset`, `asset_folder`, `public_id` and `signature` as given.
 * Every value is chosen and signed by the API; the secret is never here.
 */
export class PhotoUploadTicketDto {
  @ApiProperty({ format: 'uuid', description: 'The upload, for `confirm` (and the listing’s `photoUploadIds`)' }) id: string;
  @ApiProperty({ example: 'https://api.cloudinary.com/v1_1/demo/image/upload' }) uploadUrl: string;
  @ApiProperty({ example: 'demo' }) cloudName: string;
  @ApiProperty({ description: 'Cloudinary’s public API key (`api_key`)' }) apiKey: string;
  @ApiProperty({ example: 1796411361, description: 'Unix seconds, signed; Cloudinary accepts it for one hour' }) timestamp: number;
  @ApiProperty({ description: '`upload_preset`' }) uploadPreset: string;
  @ApiProperty({ example: 'binah-shelf/listings', description: '`asset_folder`' }) assetFolder: string;
  @ApiProperty({ format: 'uuid', description: '`public_id`, chosen by the API' }) publicId: string;
  @ApiProperty({ description: '`signature`' }) signature: string;
}

/** Cloudinary's answer to the upload, as the browser received it: only its signed part. */
export class ConfirmPhotoUploadDto {
  @ApiProperty({ example: 1796411361, description: 'Cloudinary’s `version`' })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  version: number;

  @ApiProperty({ example: '912d90b6fe28aa6820cf928bc440a65a0f36e002', description: 'Cloudinary’s `signature` of the answer (hex)' })
  @IsString()
  @Matches(/^(?:[0-9a-fA-F]{40}|[0-9a-fA-F]{64})$/)
  signature: string;
}

/** A ready photo: checked by the API with Cloudinary’s own report, attachable to a listing. */
export class PhotoUploadDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ description: 'Its delivery URL (built by the API)' }) url: string;
  @ApiProperty({ example: 1500 }) width: number;
  @ApiProperty({ example: 2000 }) height: number;
}

/** Whether photos can be sent (the five Cloudinary variables are set). */
export class PhotoUploadsAvailabilityDto {
  @ApiProperty() available: boolean;
  @ApiProperty({ example: PHOTO_BYTES_MAX, description: 'Bytes, as Cloudinary stores the photo' }) maxBytes: number;
  @ApiProperty({ type: [String], example: [...PHOTO_FORMATS] }) formats: string[];
}
