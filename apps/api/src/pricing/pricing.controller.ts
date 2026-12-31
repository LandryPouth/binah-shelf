import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service.js';
import { Pricing } from './pricing.service.js';
import { shopRateBps } from './service-fees.js';

/** `GET /v1/pricing` (story 08-12): the shop's part only, nothing else of the rates. */
export class PublicPricingDto {
  @ApiProperty({ example: 650, description: 'The shop’s part of the total rate on its books, in basis points (650 = 6.5 %); 0: the reader pays the whole fee' })
  shopRateBps: number;
}

/** Public: `/sell`, the listing studio's preview and the sellers' help say what a shop pays. */
@ApiTags('pricing')
@Controller('pricing')
export class PricingController {
  constructor(
    private readonly pricing: Pricing,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @ApiOkResponse({ type: PublicPricingDto })
  async read(): Promise<PublicPricingDto> {
    return { shopRateBps: shopRateBps(await this.pricing.current(this.prisma)) };
  }
}
