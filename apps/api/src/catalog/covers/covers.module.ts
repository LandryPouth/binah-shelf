import { Module } from '@nestjs/common';
import { AuditModule } from '../../audit/public/index.js';
import { ImagesModule } from '../../common/images/images.module.js';
import { CoverBudget } from './cover-budget.js';
import { CoverSource } from './cover-source.js';
import { createCoverSource } from './covers.config.js';
import { COVER_BUDGET, EditionCovers } from './edition-covers.service.js';

/**
 * The editions' covers (story 15-01): looked up at Open Library by ISBN-13, copied once to
 * Cloudinary, taken down by an admin with an audit row. The one part of `catalog` that talks to
 * Cloudinary (dependency-cruiser `images-via-listings-only` lets this folder, and only it, in).
 */
@Module({
  imports: [ImagesModule, AuditModule],
  providers: [
    EditionCovers,
    { provide: CoverSource, useFactory: () => createCoverSource() },
    { provide: COVER_BUDGET, useValue: new CoverBudget() },
  ],
  exports: [EditionCovers],
})
export class CoversModule {}
