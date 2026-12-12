import { ArrayMaxSize, IsInt, IsOptional, IsString, Max, MaxLength, Min, ValidateNested, validate } from 'class-validator';
import { Type } from 'class-transformer';
import { plainToInstance } from 'class-transformer';
import { CharLength } from '../validation/char-length.js';
import { invalidFields } from './validation.js';
import { ListingCopyDto } from '../../listings/seller-listings.dto.js';

class Address {
  @IsString()
  @MaxLength(80)
  city: string;
}

class Listing {
  @IsOptional()
  @CharLength(1, 500)
  description?: string;

  @IsInt()
  @Min(100)
  @Max(5_000_000)
  priceXaf: number;

  @IsOptional()
  @ArrayMaxSize(3)
  tags?: string[];

  @IsOptional()
  @ValidateNested()
  @Type(() => Address)
  address?: Address;
}

const errorsOf = async (plain: object) => validate(plainToInstance(Listing, plain));

describe('invalidFields limits (story 12-02, R2)', () => {
  it('limits: the constraint of a length rule travels with it, never the value sent', async () => {
    const fields = invalidFields(await errorsOf({ description: 'x'.repeat(501), priceXaf: 1000 }));
    expect(fields).toEqual([{ field: 'description', rules: ['charLength'], limits: { min: 1, max: 500 } }]);
    expect(JSON.stringify(fields)).not.toContain('xxx');
  });

  it('a bound and a size rule carry theirs; a rule without a bound carries none', async () => {
    const fields = invalidFields(await errorsOf({ priceXaf: 50, tags: ['a', 'b', 'c', 'd'] }));
    expect(fields).toEqual([
      { field: 'priceXaf', rules: ['min'], limits: { min: 100 } },
      { field: 'tags', rules: ['arrayMaxSize'], limits: { max: 3 } },
    ]);
    expect(invalidFields(await errorsOf({ priceXaf: 'cent' }))).toEqual([{ field: 'priceXaf', rules: ['max', 'min', 'isInt'], limits: { min: 100, max: 5_000_000 } }]);
  });

  it('a nested field reads its own class', async () => {
    expect(invalidFields(await errorsOf({ priceXaf: 1000, address: { city: 'y'.repeat(81) } }))).toEqual([
      { field: 'address.city', rules: ['maxLength'], limits: { max: 80 } },
    ]);
  });

  it('without the object (an error built by hand), no limits', () => {
    expect(invalidFields([{ property: 'name', constraints: { maxLength: 'too long' }, children: [] }])).toEqual([{ field: 'name', rules: ['maxLength'] }]);
  });
});

describe('the validation pipe (story 12-02, R2)', () => {
  it('answers VALIDATION_FAILED with the limits of a DTO field', async () => {
    const { createValidationPipe } = await import('./validation.js');
    const pipe = createValidationPipe();
    const refused = await pipe.transform({ description: 'é'.repeat(501), priceXaf: 1000 }, { type: 'body', metatype: Listing }).catch((error: unknown) => error);
    const body = (refused as { getResponse(): { code: string; details: unknown } }).getResponse();
    expect(body.code).toBe('VALIDATION_FAILED');
    expect(body.details).toEqual([{ field: 'description', rules: ['charLength'], limits: { min: 1, max: 500 } }]);
  });
});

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
