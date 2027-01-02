import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';

const VERDICTS = ['MATCH', 'IN_FLIGHT', 'FEES', 'DRIFT'] as const;
const FAILURES = ['UNREACHABLE', 'REFUSED', 'NOT_A_BALANCE', 'MOVING'] as const;

/** One comparison as « Argent » says it (story 08-09). Whole CFA francs; the amounts are null on a failed one. */
export class MoneyRunDto {
  @ApiProperty({ type: String, format: 'date-time', description: 'When it was last tried' }) at: Date;
  @ApiProperty({ enum: VERDICTS, enumName: 'ReconciliationVerdict', nullable: true }) verdict: (typeof VERDICTS)[number] | null;
  @ApiProperty({ enum: FAILURES, enumName: 'ReconciliationFailure', nullable: true }) failure: (typeof FAILURES)[number] | null;
  @ApiProperty({ description: 'A failed night with no try left (08:00 passed, or an earlier day)' }) final: boolean;
  @ApiProperty({ description: 'A night comparison older than the last one due: the job has not run since' }) stale: boolean;
  @ApiProperty({ type: Number, nullable: true, description: 'MMGate’s balance, rounded down' }) soldeXaf: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'What the ledger says MMGate holds' }) cashXaf: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Paid by MMGate, not yet written in the ledger' }) paidNotBookedXaf: number | null;
  @ApiProperty({ type: Number, nullable: true }) inFlightOutXaf: number | null;
  @ApiProperty({ type: Number, nullable: true }) inFlightInXaf: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'The most MMGate’s fees not recorded can be' }) feeMaxXaf: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'SOLDE − (ledger − paid not written): below 0, MMGate has less' }) differenceXaf: number | null;
  @ApiProperty({ description: 'Payments received with no entry' }) unbooked: number;
  @ApiProperty({ description: 'Entries with no such payment' }) stray: number;
  @ApiProperty({ description: 'Ended payouts or refunds wrongly written' }) payouts: number;
}

/** Each on its natural side: what is owed by shops is apart from what is available to others. */
export class MoneyTotalsDto {
  @ApiProperty() heldXaf: number;
  @ApiProperty() setAsideXaf: number;
  @ApiProperty({ description: 'The sum of the shops’ balances above 0' }) availableXaf: number;
  @ApiProperty({ description: 'The sum of the shops’ balances below 0, as a positive figure' }) owedByShopsXaf: number;
  @ApiProperty() inFlightXaf: number;
  @ApiProperty() refundsXaf: number;
  @ApiProperty() revenueXaf: number;
  @ApiProperty() providerFeesXaf: number;
  @ApiProperty() withdrawnXaf: number;
  @ApiProperty({ description: 'Earned − MMGate’s fees − withdrawn − owed by shops, never below 0' }) yoursXaf: number;
}

export class MoneyCountsDto {
  @ApiProperty({ description: 'Payouts and refunds held or unknown' }) sendingsWaiting: number;
  @ApiProperty({ description: 'Payments in doubt that wait for a check' }) operationsToCheck: number;
  @ApiProperty({ description: 'Payments received too late this month' }) latePayments: number;
}

export class MoneyViewDto {
  @ApiProperty({ description: 'The provider is the simulated one: its balance says nothing real' }) simulated: boolean;
  @ApiProperty({ type: MoneyRunDto, nullable: true, description: 'The last night’s comparison' }) night: MoneyRunDto | null;
  @ApiProperty({ type: MoneyRunDto, nullable: true, description: 'A comparison by hand newer than the night’s' }) byHand: MoneyRunDto | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'The last comparison MMGate answered' }) lastComparedAt: Date | null;
  @ApiProperty({ type: MoneyRunDto, nullable: true, description: 'When the night has no verdict: the last comparison that had one, a night’s or one by hand, made before or after it' }) answeredNight: MoneyRunDto | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'When the night has no verdict: when MMGate last answered a comparison' }) silentSince: Date | null;
  @ApiProperty({ type: MoneyTotalsDto }) totals: MoneyTotalsDto;
  @ApiProperty({ type: MoneyCountsDto }) counts: MoneyCountsDto;
}

export class ShopMoneyDto {
  @ApiProperty() storeId: string;
  @ApiProperty() name: string;
  @ApiProperty() heldXaf: number;
  @ApiProperty() availableXaf: number;
  @ApiProperty() owedXaf: number;
  @ApiProperty() inFlightXaf: number;
}

export class ShopMoneyListDto {
  @ApiProperty({ type: [ShopMoneyDto], description: 'Those that owe first, then by what is available; 50 at most' }) shops: ShopMoneyDto[];
  @ApiProperty({ type: String, nullable: true, description: 'For the next page; null on the last one' }) nextCursor: string | null;
}

export const SHOPS_CURSOR = /^-?\d{1,16}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export class ShopMoneyQueryDto {
  @ApiPropertyOptional({ description: '`nextCursor` of the page before' })
  @IsOptional()
  @Matches(SHOPS_CURSOR)
  after?: string;
}

export class MoneyComparedDto {
  @ApiProperty({ type: MoneyRunDto }) run: MoneyRunDto;
}
