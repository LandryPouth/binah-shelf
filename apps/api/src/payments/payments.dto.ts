import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsObject, IsOptional, IsString, Matches, MaxLength, ValidateNested } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { DIAL_STEPS, type DialStep } from './dial-code.js';

export const PAYMENT_OPERATORS = ['MTN', 'ORANGE'] as const;
export type PaymentOperatorName = (typeof PAYMENT_OPERATORS)[number];

/** What the reader's page reads (story 08-01): every 3 s, 3 min with MTN, then « Vérification en cours »; 5 with Orange (08-02). */
export const READER_PAYMENT_STATES = ['WAITING_PHONE', 'PAID', 'FAILED', 'CHECKING', 'REFUND_DUE'] as const;
export type ReaderPaymentState = (typeof READER_PAYMENT_STATES)[number];

/** Why a payment failed, for the page's sentence; null otherwise. */
export const PAYMENT_FAILURES = ['REFUSED', 'DUPLICATE', 'BAD_NUMBER', 'UNAVAILABLE'] as const;
export type PaymentFailure = (typeof PAYMENT_FAILURES)[number];

/** A Cameroon mobile number without its prefix: 9 digits from 6. Spaces, dots and a +237 / 237 / 00237 prefix are dropped first. */
export const MSISDN = /^6\d{8}$/;

export function msisdnOf(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const digits = value.replace(/[\s.\-()]/g, '');
  return digits.replace(/^(?:\+|00)?237(?=6\d{8}$)/, '');
}

/** What another order's same request may still do (story 08-11): go through, or it just did. */
export const OTHER_REQUEST_STATES = ['OPEN', 'RECEIVED'] as const;
export type OtherState = (typeof OTHER_REQUEST_STATES)[number];
/** The screens of a payment refused as a probable duplicate. */
export const DUPLICATE_STEPS = ['WAIT', 'READY', 'CLOSED'] as const;
export type DuplicateStep = (typeof DUPLICATE_STEPS)[number];

/** No field: the payment is the session's order's; any query field is refused by the validation pipe. */
export class PaymentQueryDto {}

/** Another order of the reader's with the same request, under way or just received (story 08-11): as `current` and a 409 name it. */
export class OtherRequestDto {
  @ApiProperty({ example: 'BNH-1512-0001' })
  @IsString()
  @MaxLength(32)
  orderRef!: string;

  @ApiProperty({ enum: OTHER_REQUEST_STATES, description: 'OPEN: its request may still go through. RECEIVED: its money came.' })
  @IsIn(OTHER_REQUEST_STATES)
  state!: OtherState;
}

export class PayOrderDto {
  @ApiProperty({ enum: PAYMENT_OPERATORS, description: 'Read only for a number neither MTN nor Orange is known to own: any other number says its operator.' })
  @IsIn(PAYMENT_OPERATORS)
  operator!: PaymentOperatorName;

  @ApiProperty({ example: '671731430', description: 'The paying number, 9 digits from 6 (spaces and a +237 prefix are dropped).' })
  @Transform(({ value }) => msisdnOf(value))
  @IsString()
  @Matches(MSISDN, { message: 'msisdn must be a Cameroon mobile number (9 digits from 6)' })
  msisdn!: string;

  @ApiPropertyOptional({ description: 'Required `true` when the operator is Orange: the payer read that they dial a code within 3 minutes.' })
  @IsOptional()
  @IsBoolean()
  consent?: boolean;

  @ApiPropertyOptional({ description: '« Payer quand même » (story 08-11): a request identical to an earlier one is meant. Ignored when nothing asks for it.' })
  @IsOptional()
  @IsBoolean()
  confirmDuplicate?: boolean;

  @ApiPropertyOptional({ type: () => OtherRequestDto, description: 'With `confirmDuplicate`: the other order’s request exactly as the reader was shown it.' })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => OtherRequestDto)
  confirmOther?: OtherRequestDto;
}

export class PaymentDialDto {
  @ApiProperty({ enum: DIAL_STEPS, description: 'ASKING: the operator has not answered yet. OPEN: dial `code`. OVER: the time is over. NONE: no usable code was given.' })
  step!: DialStep;

  @ApiProperty({ nullable: true, type: String, description: 'The USSD code to dial, digits, `*` and `#` only; set in OPEN only.' })
  code!: string | null;

  @ApiProperty({ nullable: true, type: Number, description: 'Whole seconds left to dial, on the server’s clock; set in OPEN only.' })
  secondsLeft!: number | null;
}

export class PaymentDuplicateDto {
  @ApiProperty({ enum: DUPLICATE_STEPS, description: 'WAIT: this number may be tried again in `secondsLeft`. READY: it may be, once confirmed. CLOSED: the reservation ends too soon for that.' })
  step!: DuplicateStep;

  @ApiProperty({ nullable: true, type: Number, description: 'Whole seconds left of the wait, on the server’s clock; set in WAIT only.' })
  secondsLeft!: number | null;

  @ApiProperty({ description: 'The reservation still leaves time to pay with another number.' })
  canPayOther!: boolean;

  @ApiProperty({ nullable: true, type: Number, description: 'Whole seconds left of the reservation, on the server’s clock: when the page reads again, whatever the phone’s date.' })
  holdSecondsLeft!: number | null;

  @ApiProperty({ nullable: true, type: Number, description: 'Whole seconds during which this payment’s number can still be asked (the reservation less its operator’s minimum): when the page reads again.' })
  askSecondsLeft!: number | null;

  @ApiProperty({ nullable: true, type: Number, description: 'Whole seconds during which an Orange number can still be asked; 0: « another number » can only be an MTN one.' })
  orangeSecondsLeft!: number | null;

  @ApiProperty({ type: () => OtherRequestDto, nullable: true, description: 'Another order of the reader’s with the same request, else null.' })
  other!: OtherRequestDto | null;
}

export class PaymentDto {
  @ApiProperty({ format: 'uuid', description: 'The order’s payment: the same one answers a replay.' })
  paymentId!: string;

  @ApiProperty({ enum: READER_PAYMENT_STATES, description: 'REFUND_DUE: the money came, but the order could no longer be paid: it is owed back to the reader.' })
  state!: ReaderPaymentState;

  @ApiProperty({ enum: PAYMENT_FAILURES, nullable: true, type: String, description: 'Why it failed (state FAILED), else null.' })
  failure!: PaymentFailure | null;

  @ApiProperty({ enum: PAYMENT_OPERATORS })
  operator!: PaymentOperatorName;

  @ApiProperty({ example: '671731430', description: 'The paying number (the reader’s own).' })
  msisdn!: string;

  @ApiProperty({ description: 'Whole CFA francs asked.' })
  amountXaf!: number;

  @ApiProperty({ description: 'The order can no longer be paid (expired, cancelled, or its reservation is over): a request still on the phone must not be confirmed.' })
  orderEnded!: boolean;

  @ApiProperty({ type: () => PaymentDialDto, nullable: true, description: 'An Orange payment awaiting its payer (WAITING_PHONE): what to show of the code; else null.' })
  dial!: PaymentDialDto | null;

  @ApiProperty({ type: () => PaymentDuplicateDto, nullable: true, description: 'A payment refused as a probable duplicate (failure DUPLICATE), its order not ended: when the same number may be tried again; else null.' })
  duplicate!: PaymentDuplicateDto | null;
}
