import { Module } from '@nestjs/common';
import { AdminPingController } from './ping.controller.js';

/** The admin desk (epic 10). Every controller here carries `@Roles('ADMIN')`. */
@Module({ controllers: [AdminPingController] })
export class AdminModule {}
