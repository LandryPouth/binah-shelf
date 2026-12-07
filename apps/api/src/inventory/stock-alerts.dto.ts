import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';
import { STOCK_STATES, type StockState, THRESHOLD_MAX, THRESHOLD_MIN } from './stock-state.js';

/** « Alerte stock bas à » (story 05-04): saved on its own; unknown fields are refused (the global pipe). */
export class StockThresholdDto {
  @ApiProperty({ example: 3, minimum: THRESHOLD_MIN, maximum: THRESHOLD_MAX, description: '« Stock bas » once available stock is at or below it; 0 = never an alert. A whole number, 0–99' })
  @IsInt()
  @Min(THRESHOLD_MIN)
  @Max(THRESHOLD_MAX)
  threshold: number;
}

/** The copy's threshold as saved, and where its stock now stands. */
export class StockThresholdResultDto {
  @ApiProperty({ format: 'uuid' }) listingId: string;
  @ApiProperty({ example: 3, minimum: THRESHOLD_MIN, maximum: THRESHOLD_MAX }) lowStockThreshold: number;
  @ApiProperty({ enum: STOCK_STATES, enumName: 'StockState', description: 'LOW « Stock bas »; SOLD_OUT « Épuisé »; IN_STOCK; OFF_SALE (a draft or a withdrawn copy)' })
  stockState: StockState;
}

/** The counts of the chips of « Mes livres » and the storefront's « Aujourd'hui » line. Story 05-05 extends it. */
export class StockSummaryDto {
  @ApiProperty({ example: 2, minimum: 0, description: '« Stock bas »: published copies with a threshold above 0, some on hand, and available stock (on hand − held) at or below the threshold' })
  low: number;
  @ApiProperty({ example: 1, minimum: 0, description: '« Épuisés »: published copies with nothing on hand' })
  soldOut: number;
  @ApiProperty({ example: 3, minimum: 0, description: '« Réservés »: copies with some held for a checkout, whatever their status' })
  reserved: number;
}
