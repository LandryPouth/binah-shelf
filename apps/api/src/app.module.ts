import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CatalogModule } from './catalog/catalog.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({ imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule, CatalogModule] })
export class AppModule {}
