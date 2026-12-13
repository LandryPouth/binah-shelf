import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { LocalizedDto } from '../translation/public/index.js';
import {
  City,
  StoreActivityType,
  StoreSpeciality,
} from '../generated/prisma/enums.js';

/** What a shop has in stock: some new copy, some used one (any condition but new). */
export const STOCK_CONDITIONS = ['NEW', 'USED'] as const;
export type StockCondition = (typeof STOCK_CONDITIONS)[number];

/**
 * What a visitor sees of an approved shop, the same in the list and on its page (stories
 * 03-01, 03-05). An allowlist: never its number, owner, status or the admin's note.
 */
export class PublicStoreSummaryDto {
  @ApiProperty({ example: 'page-neuve' }) slug: string;
  @ApiProperty({ example: 'Page Neuve' }) name: string;
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ example: 'Bastos' }) district: string;
  @ApiProperty({
    type: LocalizedDto,
    nullable: true,
    description:
      'One sentence, at most 120 characters, in the reader’s language when translated (story 12-06: the page’s; the list reads the translation memory only); null when the shop has none',
  })
  tagline: LocalizedDto | null;
  @ApiProperty({
    enum: StoreSpeciality,
    enumName: 'StoreSpeciality',
    isArray: true,
  })
  specialities: StoreSpeciality[];
  @ApiProperty({
    description: 'Copies in stock (the sum of their quantities)',
    example: 25,
  })
  inStock: number;
}

/** One row of `GET /v1/stores`: the summary, and whether it has new and used copies in stock. */
export class PublicStoreListItemDto extends PublicStoreSummaryDto {
  @ApiProperty({
    enum: STOCK_CONDITIONS,
    enumName: 'StockCondition',
    isArray: true,
    description: '`NEW` when a new copy is in stock, `USED` when a used one is',
  })
  conditions: StockCondition[];
}

/** A shop's page (`GET /v1/stores/{slug}`): the summary, plus where and since when. */
export class PublicStoreDto extends PublicStoreSummaryDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Address and landmark, as the seller writes them',
  })
  address: string | null;
  @ApiProperty({
    type: LocalizedDto,
    nullable: true,
    description:
      '« À propos »: plain text, paragraphs kept (story 03-07), in the reader’s language when translated (story 12-06); null when the shop has none',
  })
  about: LocalizedDto | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: '« Horaires »: one line (story 03-07)',
    example: 'Lun – sam · 9 h – 19 h · dimanche fermé',
  })
  hours: string | null;
  @ApiProperty({
    enum: StoreActivityType,
    enumName: 'StoreActivityType',
    nullable: true,
  })
  activityType: StoreActivityType | null;
  @ApiProperty({
    type: String,
    format: 'date',
    description:
      'The first day of the month the shop opened on Binah Shelf (approved)',
    example: '2026-11-01',
  })
  since: string;
  @ApiProperty({ description: 'Of `inStock`, the used copies', example: 6 })
  usedInStock: number;
}

/** `GET /v1/stores`: each filter narrows; none, every approved shop. */
export class PublicStoresQueryDto {
  @ApiPropertyOptional({ enum: City, enumName: 'City' })
  @IsOptional()
  @IsEnum(City)
  city?: City;

  @ApiPropertyOptional({ enum: StoreSpeciality, enumName: 'StoreSpeciality' })
  @IsOptional()
  @IsEnum(StoreSpeciality)
  speciality?: StoreSpeciality;

  @ApiPropertyOptional({
    enum: STOCK_CONDITIONS,
    enumName: 'StockCondition',
    description: 'Only the shops with such a copy in stock',
  })
  @IsOptional()
  @IsEnum(STOCK_CONDITIONS)
  condition?: StockCondition;
}

export class StoreCityCountDto {
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ example: 2 }) count: number;
}

export class PublicStoreListDto {
  /** Sorted by name. */
  @ApiProperty({
    type: [PublicStoreListItemDto],
    description: 'The approved shops the filters keep, by name',
  })
  items: PublicStoreListItemDto[];
  @ApiProperty({
    type: [StoreCityCountDto],
    description:
      'Per city with any, the approved shops the other filters (not `city`) keep: the chips « Yaoundé · 2 »',
  })
  cities: StoreCityCountDto[];
}
