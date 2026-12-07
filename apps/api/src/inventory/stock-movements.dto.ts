import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsString, Max, Min, NotEquals, ValidateIf } from 'class-validator';
import { StockMovementType, StockReason } from '../generated/prisma/enums.js';
import { FitsDelta, KeepsStockInBounds, NOTE_MAX, STOCK_MAX, STOCK_MIN, StockNote, tidyNote } from './stock-rules.js';

/**
 * « Enregistrer le mouvement » (story 05-01): the change, its reason, an optional note and the
 * quantity the seller saw. Unknown fields are refused (the global pipe); every rule is checked
 * here, before any write.
 */
export class CreateStockMovementDto {
  @ApiProperty({ example: -1, minimum: -STOCK_MAX, maximum: STOCK_MAX, description: 'The change of the on-hand quantity: a whole number, not 0; the result stays within 0–999' })
  @IsInt()
  @NotEquals(0)
  @Min(-STOCK_MAX)
  @Max(STOCK_MAX)
  @KeepsStockInBounds()
  delta: number;

  @ApiProperty({
    enum: StockReason,
    enumName: 'StockReason',
    description:
      'Why. « + »: RESTOCK_RECEIVED « Réassort reçu », COUNT_ERROR « Erreur de comptage ». « − »: SOLD_IN_SHOP « Vendu en boutique », DAMAGED « Abîmé, retiré de la vente », LOST « Perdu », COUNT_ERROR. A reason of the other sign is refused',
  })
  @IsEnum(StockReason)
  @FitsDelta()
  reason: StockReason;

  @ApiProperty({ required: false, maxLength: NOTE_MAX, example: 'Vendu au comptoir', description: '« Note », trimmed, 1–200 characters; empty is none; null is refused' })
  @Transform(tidyNote)
  @ValidateIf((_: CreateStockMovementDto, value: unknown) => value !== undefined)
  @IsString()
  @StockNote()
  note?: string;

  @ApiProperty({
    example: 1,
    minimum: STOCK_MIN,
    maximum: STOCK_MAX,
    description: 'The quantity the seller saw: the change lands only if the stock still holds it (409 STOCK_CHANGED otherwise), so a double tap or a stale screen never moves it twice',
  })
  @IsInt()
  @Min(STOCK_MIN)
  @Max(STOCK_MAX)
  expectedQuantity: number;
}

/** One movement as the seller sees it. */
export class StockMovementDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: StockMovementType, enumName: 'StockMovementType' }) type: StockMovementType;
  @ApiProperty({ enum: StockReason, enumName: 'StockReason', nullable: true, type: String }) reason: StockReason | null;
  @ApiProperty({ example: -1 }) delta: number;
  @ApiProperty({ example: 0 }) quantityAfter: number;
  @ApiProperty({ nullable: true, type: String, example: 'Vendu au comptoir' }) note: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
}

/** The answer: the copy's new quantity and the movement written. */
export class StockCorrectionDto {
  @ApiProperty({ format: 'uuid' }) listingId: string;
  @ApiProperty({ example: 0 }) quantity: number;
  @ApiProperty({ type: StockMovementDto }) movement: StockMovementDto;
}
