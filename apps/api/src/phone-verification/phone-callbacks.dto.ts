import { ApiProperty } from '@nestjs/swagger';

/** « Être rappelé par l'équipe » (story 03-02), waiting on the guichet (story 03-04). Admin only. */
export class CallbackRequestDto {
  @ApiProperty({ format: 'uuid', description: 'The request’s journal line.' }) id: string;
  @ApiProperty({ type: String, format: 'date-time' }) requestedAt: string;
  @ApiProperty({ example: 'Aïcha Bello' }) name: string;
  @ApiProperty({ example: '+237 6•• •• •• 21' }) phoneMasked: string;
  @ApiProperty({ example: '+237699124021', description: 'In full, for « Appeler » (`tel:`).' }) phone: string;
}

export class CallbackRequestListDto {
  /** Oldest first; at most `CALLBACK_QUEUE_MAX`. */
  @ApiProperty({ type: [CallbackRequestDto] }) items: CallbackRequestDto[];
}
