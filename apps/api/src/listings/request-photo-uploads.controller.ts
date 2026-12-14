import { Body, Controller, Delete, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../identity/public/index.js';
import { ConfirmPhotoUploadDto, PhotoUploadDto, PhotoUploadTicketDto } from './photo-uploads.dto.js';
import { PhotoUploadsService, uploadNotFound } from './photo-uploads.service.js';

const NOT_CONFIGURED = 'IMAGES_NOT_CONFIGURED: photos are not configured on this API';
const uploadId = new ParseUUIDPipe({ exceptionFactory: uploadNotFound });

/**
 * « Une photo de la couverture ? » (story 11-04): a reader's request cover, sent as a copy's photo
 * is (signed direct upload to Cloudinary, then confirmed), under the reader's own limits.
 */
@ApiTags('requests')
@UseGuards(JwtAuthGuard)
@Controller('request-photos')
export class RequestPhotoUploadsController {
  constructor(private readonly uploads: PhotoUploadsService) {}

  @Post()
  @ApiCreatedResponse({ type: PhotoUploadTicketDto, description: 'A pending upload and the parameters the API signed' })
  @ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'TOO_MANY_UPLOADS: per reader, 10 an hour, 20 a day, or 3 on no request' })
  @ApiServiceUnavailableResponse({ type: ApiErrorDto, description: NOT_CONFIGURED })
  create(@CurrentUser() user: SessionUser): Promise<PhotoUploadTicketDto> {
    return this.uploads.createForReader(user);
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: PhotoUploadDto, description: 'Ready: verified, then checked with Cloudinary’s own report' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED; UPLOAD_NOT_VERIFIED; PHOTO_TOO_LARGE (over 10 MB); PHOTO_FORMAT_REFUSED (not JPEG, PNG, WebP or HEIC)' })
  @ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'UPLOAD_NOT_FOUND: unknown, removed or refused, or another reader’s' })
  @ApiServiceUnavailableResponse({ type: ApiErrorDto, description: `${NOT_CONFIGURED}; IMAGES_UNAVAILABLE: Cloudinary did not answer` })
  confirm(@CurrentUser() user: SessionUser, @Param('id', uploadId) id: string, @Body() dto: ConfirmPhotoUploadDto): Promise<PhotoUploadDto> {
    return this.uploads.confirmForReader(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Removed from the form: the asset destroyed (or left for the daily cleanup)' })
  @ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'UPLOAD_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'PHOTO_ATTACHED: on a request already' })
  @ApiServiceUnavailableResponse({ type: ApiErrorDto, description: NOT_CONFIGURED })
  async discard(@CurrentUser() user: SessionUser, @Param('id', uploadId) id: string): Promise<void> {
    await this.uploads.discardForReader(user, id);
  }
}
