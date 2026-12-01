import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { City, StoreStatus } from '../generated/prisma/enums.js';

/** `GET /v1/admin/shop-applications?status=`: PENDING when absent. */
export class ShopApplicationsQueryDto {
  @ApiPropertyOptional({ enum: StoreStatus, enumName: 'StoreStatus', default: StoreStatus.PENDING })
  @IsOptional()
  @IsEnum(StoreStatus)
  status?: StoreStatus;
}

export class ApplicantDto {
  @ApiProperty({ example: 'Aïcha Bello' }) name: string;
}

/** A shop application as the admin desk sees it: the shop, its status, who asked and when. */
export class ReviewedShopDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'page-neuve' }) slug: string;
  @ApiProperty({ example: 'Page Neuve' }) name: string;
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ example: 'Bastos' }) district: string;
  @ApiProperty({ enum: StoreStatus, enumName: 'StoreStatus' }) status: StoreStatus;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) submittedAt: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) reviewedAt: string | null;
  @ApiProperty({ type: ApplicantDto }) owner: ApplicantDto;
}

export class ShopApplicationListDto {
  /** Oldest first; at most `SHOP_QUEUE_MAX`. */
  @ApiProperty({ type: [ReviewedShopDto] }) items: ReviewedShopDto[];
}
