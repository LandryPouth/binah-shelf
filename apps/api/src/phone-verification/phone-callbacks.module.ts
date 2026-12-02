import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/public/index.js';
import { PhoneCallbacks } from './phone-callbacks.js';

/**
 * The callback requests for the guichet (story 03-04), imported by `AdminModule`. No controller
 * here: a module the admin space imports holds only admin routes (roles-coverage.spec.ts).
 */
@Module({ imports: [AuditModule], providers: [PhoneCallbacks], exports: [PhoneCallbacks] })
export class PhoneCallbacksModule {}
