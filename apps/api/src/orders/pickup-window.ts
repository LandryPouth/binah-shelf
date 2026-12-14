import type { OrderPickupWindowDto } from './orders.dto.js';

/**
 * The pickup half-day as data (story 12-08), with its ISO weekday (1 = Monday) so the page names
 * the day in its own language; null when the order has none or its label could not be read.
 */
export function pickupWindow(row: { pickupDay: string | null; pickupFrom: number | null; pickupTo: number | null }): OrderPickupWindowDto | null {
  if (row.pickupDay === null || row.pickupFrom === null || row.pickupTo === null) return null;
  const weekday = ((new Date(`${row.pickupDay}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
  return { day: row.pickupDay, weekday, from: row.pickupFrom, to: row.pickupTo };
}
