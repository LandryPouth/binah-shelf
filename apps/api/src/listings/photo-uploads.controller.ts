import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { ConfirmPhotoUploadDto, PhotoUploadDto, PhotoUploadsAvailabilityDto, PhotoUploadTicketDto } from './photo-uploads.dto.js';
import { PhotoUploadsService, uploadNotFound } from './photo-uploads.service.js';

const NOT_APPROVED = 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved';
const NOT_CONFIGURED = 'IMAGES_NOT_CONFIGURED: photos are not configured on this API';
const uploadId = new ParseUUIDPipe({ exceptionFactory: uploadNotFound });

/**
 * « Photos de l'exemplaire » (story 04-03): signed direct upload to Cloudinary. The browser asks
 * a ticket, posts the file to Cloudinary with it, then confirms with Cloudinary's signed answer.
 */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller/photo-uploads')
export class PhotoUploadsController {
  constructor(private readonly uploads: PhotoUploadsService) {}

  @Get('availability')
  @ApiOkResponse({ type: PhotoUploadsAvailabilityDto, description: 'Whether the form can offer photos' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: 'FORBIDDEN (not a seller)' })
  availability(): PhotoUploadsAvailabilityDto {
    return this.uploads.availability();
  }

  @Post()
  @ApiCreatedResponse({ type: PhotoUploadTicketDto, description: 'A pending upload and the parameters the API signed' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'TOO_MANY_UPLOADS: per shop, 60 an hour, 150 a day, or 30 on no listing (removed ones included, until the daily cleanup)' })
  @ApiServiceUnavailableResponse({ type: ApiErrorDto, description: NOT_CONFIGURED })
  create(@CurrentUser() user: SessionUser): Promise<PhotoUploadTicketDto> {
    return this.uploads.create(user);
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: PhotoUploadDto, description: 'Ready: verified, then checked with Cloudinary’s own report' })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description:
      'VALIDATION_FAILED; UPLOAD_NOT_VERIFIED (the answer’s signature, public id, version or folder, or a side over 2000 px: not sent through the preset); PHOTO_TOO_LARGE (over 10 MB); PHOTO_FORMAT_REFUSED (not JPEG, PNG, WebP or HEIC). A refused upload is removed and its asset destroyed',
  })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'UPLOAD_NOT_FOUND: unknown, removed or refused, or not the caller’s shop’s' })
  @ApiServiceUnavailableResponse({ type: ApiErrorDto, description: `${NOT_CONFIGURED}; IMAGES_UNAVAILABLE: Cloudinary did not answer` })
  confirm(@CurrentUser() user: SessionUser, @Param('id', uploadId) id: string, @Body() dto: ConfirmPhotoUploadDto): Promise<PhotoUploadDto> {
    return this.uploads.confirm(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Removed from the form: the asset destroyed (or left for the daily cleanup)' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'UPLOAD_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'PHOTO_ATTACHED: on a listing already' })
  @ApiServiceUnavailableResponse({ type: ApiErrorDto, description: NOT_CONFIGURED })
  async discard(@CurrentUser() user: SessionUser, @Param('id', uploadId) id: string): Promise<void> {
    await this.uploads.discard(user, id);
  }
}
