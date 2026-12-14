import { describe, expect, it, vi } from 'vitest';
import { MyListingsService } from './my-listings.service.js';

/*
 * Story 10-04, criterion 7 (review round 2, P1): « Publier » a studio draft (story 15-06) applies it
 * through `applyDraft`, which takes the copy's lock itself, outside `transaction()`. A copy the owner
 * removed is refused there, under that lock: 409 `LISTING_REMOVED`, nothing written, never set back
 * to PUBLISHED. The HTTP path is proven in `test/listing-removal.e2e-spec.ts` (studio draft of a
 * removed copy refused, draft kept); this holds the guard on the apply itself.
 */
const STORE = '00000000-0000-4000-8000-000000000001';
const COPY = '00000000-0000-4000-8000-000000000002';
const EDITION = '00000000-0000-4000-8000-000000000003';

function fakeTx() {
  const removed = { id: COPY, storeId: STORE, editionId: EDITION, bookId: 'b', status: 'REMOVED', publishedAt: new Date(), useEditionCover: false, photos: [] };
  return {
    $queryRaw: vi.fn(async () => [{ id: COPY }]),
    $executeRaw: vi.fn(async () => 1),
    listing: {
      findFirst: vi.fn(async () => ({ editionId: EDITION, status: 'REMOVED' })),
      findUniqueOrThrow: vi.fn(async () => removed),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    listingPhoto: { create: vi.fn(), createMany: vi.fn(), deleteMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    bookEdition: { findUnique: vi.fn(), update: vi.fn() },
  };
}

const service = () => new MyListingsService({} as never, {} as never, {} as never, {} as never, {} as never);
const seller = { id: '00000000-0000-4000-8000-000000000009', role: 'SELLER' } as never;

describe('applyDraft on a copy the owner removed (story 10-04)', () => {
  it('refuses a change of the copy alone, writing nothing', async () => {
    const tx = fakeTx();
    await expect(service().applyDraft(tx as never, seller, STORE, COPY, { priceXaf: 5000 } as never, undefined, [])).rejects.toMatchObject({ code: 'LISTING_REMOVED' });
    expect(tx.listing.update).not.toHaveBeenCalled();
    expect(tx.listing.updateMany).not.toHaveBeenCalled();
  });

  it('refuses a change of its book before its edition is locked', async () => {
    const tx = fakeTx();
    await expect(
      service().applyDraft(tx as never, seller, STORE, COPY, { book: { title: 'Ville cruelle', author: 'Mongo Beti' } } as never, undefined, []),
    ).rejects.toMatchObject({ code: 'LISTING_REMOVED' });
    // Refused on the unlocked read: neither the edition nor the copy was locked, nothing written.
    expect(tx.$queryRaw).not.toHaveBeenCalled();
    expect(tx.$executeRaw).not.toHaveBeenCalled();
    expect(tx.listing.update).not.toHaveBeenCalled();
  });
});
