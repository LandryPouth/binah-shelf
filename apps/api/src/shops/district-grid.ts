import type { City, DeliveryDelay } from '../generated/prisma/enums.js';
import { districtKey } from './delivery-rules.js';

/**
 * A shop's delivery prices by district (story 07-08, owner's decision of 12/12/2026): read
 * straight from its zones, since a district is in one zone only (07-03's `DISTRICT_TWICE`). A zone
 * is the set of districts sharing one price; a per-district price is a one-district zone. Pure:
 * the book page shows the grid, the checkout picks from it, and the API recomputes the fee from
 * the district at `POST /v1/orders` (`handover-choice.ts`), never from the client.
 */

/** What the grid reads of a zone; `id` only when the reader may name the zone (checkout). */
export type GridZone = { id?: string; districts: string[]; restOfCity: boolean; city: City; delay: DeliveryDelay; feeXaf: number };

/** One named district and its price. */
export type DistrictPrice = { district: string; city: City; zoneId?: string; delay: DeliveryDelay; feeXaf: number };

/** The price of every other district of `city` (« Reste de Yaoundé »). */
export type RestPrice = { city: City; zoneId?: string; delay: DeliveryDelay; feeXaf: number };

export type DistrictGrid = { districts: DistrictPrice[]; rests: RestPrice[] };

/** The grid of zones read with their ids (checkout): every price names its zone. */
export type ZonedDistrictGrid = { districts: (DistrictPrice & { zoneId: string })[]; rests: (RestPrice & { zoneId: string })[] };

const byName = (a: DistrictPrice, b: DistrictPrice) => a.district.localeCompare(b.district, 'fr', { sensitivity: 'base' });

const withId = <T extends object>(value: T, id: string | undefined): T & { zoneId?: string } => (id === undefined ? value : { ...value, zoneId: id });

/** Every named district with its zone's fee and delay, sorted by name (accents and case ignored), and each city's rest. */
export function districtGrid(zones: (GridZone & { id: string })[]): ZonedDistrictGrid;
export function districtGrid(zones: GridZone[]): DistrictGrid;
export function districtGrid(zones: GridZone[]): DistrictGrid {
  const districts: DistrictPrice[] = [];
  const rests: RestPrice[] = [];
  for (const zone of zones) {
    if (zone.restOfCity) {
      rests.push(withId({ city: zone.city, delay: zone.delay, feeXaf: zone.feeXaf }, zone.id));
      continue;
    }
    for (const district of zone.districts) districts.push(withId({ district, city: zone.city, delay: zone.delay, feeXaf: zone.feeXaf }, zone.id));
  }
  return { districts: districts.sort(byName), rests };
}

/** The price of `district` of `city`: its named zone, else the city's rest, else null (the shop does not deliver there). */
export function priceOfDistrict(grid: DistrictGrid, city: City, district: string): DistrictPrice | RestPrice | null {
  const key = districtKey(district);
  return grid.districts.find((d) => d.city === city && districtKey(d.district) === key) ?? grid.rests.find((r) => r.city === city) ?? null;
}
