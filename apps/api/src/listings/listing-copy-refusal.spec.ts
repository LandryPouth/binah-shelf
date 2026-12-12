import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { invalidFields } from '../common/errors/validation.js';
import { ListingCopyDto } from './seller-listings.dto.js';

// Here rather than in common/errors: only listings reads its own DTOs (lint:deps `listings-public-only`).
describe('invalidFields on a real DTO (review 12-02 round 1, P1-2)', () => {
  it('a copy description of 501 characters: `listingText` carries its bounds, so the web can say « 500 at most »', async () => {
    const copy = plainToInstance(ListingCopyDto, { description: 'x'.repeat(501), sellerRef: 'y'.repeat(41) });
    const fields = invalidFields(await validate(copy, { skipMissingProperties: true }));
    expect(fields).toEqual(
      expect.arrayContaining([
        { field: 'description', rules: ['listingText'], limits: { min: 1, max: 500 } },
        { field: 'sellerRef', rules: ['listingText'], limits: { min: 1, max: 40 } },
      ]),
    );
  });
});
