import { Module } from '@nestjs/common';
import { SellerPingController } from './ping.controller.js';

/** The seller space (epics 03–05). Every controller here carries `@Roles(...)`. */
@Module({ controllers: [SellerPingController] })
export class SellerModule {}
