import { Module } from '@nestjs/common';
import { AuditModule } from '../../audit/public/index.js';
import { ImagesModule } from '../../common/images/images.module.js';
import { OPEN_LIBRARY_BUDGET } from '../../common/open-library/open-library-budget.js';
import { COVER_BUDGET, CoverCandidates } from './cover-candidates.service.js';
import { CoverSweep } from './cover-sweep.service.js';
import { CoverSource } from './cover-source.js';
import { createCoverSource } from './covers.config.js';
import { EditionCovers } from './edition-covers.service.js';

/**
 * The editions' covers (story 15-01): looked up at Open Library by ISBN-13 in the background (story
 * 15-08: `CoverCandidates`, swept every minute by `CoverSweep`), copied once to Cloudinary when a copy
 * of the ISBN is published, taken down by an admin with an audit row. In `listings`, the one module
 * that talks to Cloudinary (dependency-cruiser `images-via-listings-only`).
 */
@Module({
  imports: [ImagesModule, AuditModule],
  providers: [
    EditionCovers,
    CoverCandidates,
    CoverSweep,
    { provide: CoverSource, useFactory: () => createCoverSource() },
    // One Open Library budget for the process, shared with the title links of story 15-05.
    { provide: COVER_BUDGET, useValue: OPEN_LIBRARY_BUDGET },
  ],
  exports: [EditionCovers, CoverCandidates],
})
export class CoversModule {}
