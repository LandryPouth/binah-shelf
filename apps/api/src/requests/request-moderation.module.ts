import { Module } from '@nestjs/common';
import { RequestModeration } from './request-moderation.service.js';

/** The owner's hiding of a request (story 11-04), for the admin desk: no controller of the readers' or the shops'. */
@Module({ providers: [RequestModeration], exports: [RequestModeration] })
export class RequestModerationModule {}
