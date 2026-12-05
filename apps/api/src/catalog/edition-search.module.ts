import { Module } from '@nestjs/common';
import { SellerEditionsService } from './seller-editions.service.js';

/**
 * The edition search alone, without the catalogue's public controllers: what the desk's merge
 * picker needs (story 04-05). Importing CatalogModule into AdminModule would make the readers'
 * routes part of the admin space (roles-coverage.spec.ts).
 */
@Module({ providers: [SellerEditionsService], exports: [SellerEditionsService] })
export class EditionSearchModule {}
