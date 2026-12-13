import { ApiProperty } from '@nestjs/swagger';

/** `GET /v1/seller/store/suspension`: since when the seller's shop is suspended, and why. */
export class SellerSuspensionDto {
  @ApiProperty({ format: 'date-time', example: '2026-12-24T09:30:00.000Z' }) since: string;
  @ApiProperty({ description: 'As the owner typed it, never translated', example: 'Vend des copies piratées.' }) reason: string;
}
