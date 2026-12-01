import { Module } from '@nestjs/common';
import { AuditService } from './audit.service.js';

/** The journal (rule D1). Depends on prisma only; no controller. */
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
