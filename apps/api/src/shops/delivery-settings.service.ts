import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { City, DeliveryCarrier, DeliveryDelay } from '../generated/prisma/enums.js';
import type { SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { dateOf, inDouala, pauseProblem, twiceNamed } from './delivery-rules.js';
import type { DeliveryZoneDto, OrdersPauseDto, PickupDayDto, SellerDeliveryDto } from './delivery-settings.dto.js';
import { ownApprovedShop } from './own-shop.js';

/** 403 `SHOP_NOT_APPROVED` on the delivery settings: their own words, not « mettre des livres en vente » (review 07-03 P3). */
const deliveryNotApproved = () =>
  new ApiError(HttpStatus.FORBIDDEN, 'SHOP_NOT_APPROVED', 'Votre boutique doit être validée par Binah Shelf pour régler sa livraison et son retrait.');
/** The shop for a read: `FOR SHARE`. */
const forRead = { refusal: deliveryNotApproved } as const;
/** The shop for a write: `FOR NO KEY UPDATE`, so two saves of one shop run one after the other (review 07-03 P2). */
const forWrite = { lock: 'update', refusal: deliveryNotApproved } as const;

/** A refused delivery setting, naming its rule first (`districtsMissing`…), which the web says in the page's language (story 12-02). */
const invalid = (message: string, field: string, rule: string) =>
  new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', message, [{ field, rules: [rule, 'deliveryRule'] }]);
const districtTwice = (name: string) =>
  new ApiError(HttpStatus.BAD_REQUEST, 'DISTRICT_TWICE', `« ${name} » est déjà dans une autre zone : un quartier ne peut avoir qu’un tarif.`, [
    { field: 'zones', rules: ['districtOnce'] },
  ]);

const ZONE_COLUMNS = { districts: true, restOfCity: true, city: true, carrier: true, carrierName: true, delay: true, feeXaf: true } as const;

type ZoneRow = { districts: string[]; restOfCity: boolean; city: City; carrier: DeliveryCarrier; carrierName: string; delay: DeliveryDelay; feeXaf: number };

/** The zones' shape, refused before any write: districts or the rest of the city, never both nor neither; a district once. */
function checkZones(zones: DeliveryZoneDto[]): void {
  zones.forEach((zone, i) => {
    if (zone.restOfCity && zone.districts.length)
      throw invalid('Une zone « reste de la ville » ne liste pas de quartier.', `zones.${i}.districts`, 'restOfCityNoDistricts');
    if (!zone.restOfCity && !zone.districts.length)
      throw invalid('Indiquez au moins un quartier, ou choisissez « reste de la ville ».', `zones.${i}.districts`, 'districtsMissing');
  });
  const twice = twiceNamed(zones);
  if (twice) throw districtTwice(twice);
}

function checkHours(hours: PickupDayDto[]): void {
  const days = new Set<number>();
  hours.forEach((day, i) => {
    if (days.has(day.weekday)) throw invalid('Chaque jour n’a qu’une ligne d’horaires.', `hours.${i}.weekday`, 'weekdayTwice');
    days.add(day.weekday);
    if (day.opensAt >= day.closesAt) throw invalid('L’heure de fermeture vient après l’ouverture, avant minuit.', `hours.${i}.closesAt`, 'closesAfterOpens');
  });
}

/**
 * Where a shop delivers and when it is collected (story 07-03): always the shop owned by the
 * session's user and approved, never an id from the request. Each write locks the shop
 * `FOR NO KEY UPDATE` (`ownApprovedShop`) in its own transaction: a decision that takes the
 * approval away waits for it, and two saves of the same shop (double click, two tabs) run one
 * after the other, never a deadlock nor two lists of zones mixed (review 07-03 P2). Zones are
 * replaced as a whole ordered list.
 */
@Injectable()
export class DeliverySettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async mine(user: SessionUser, now = new Date()): Promise<SellerDeliveryDto> {
    return this.prisma.$transaction(async (tx) => this.read(tx, (await ownApprovedShop(tx, user.id, forRead)).id, now));
  }

  async putZones(user: SessionUser, zones: DeliveryZoneDto[], now = new Date()): Promise<SellerDeliveryDto> {
    checkZones(zones);
    return this.prisma.$transaction(async (tx) => {
      const shop = await ownApprovedShop(tx, user.id, forWrite);
      await tx.deliveryZone.deleteMany({ where: { storeId: shop.id } });
      await tx.deliveryZone.createMany({
        data: zones.map((zone, position) => ({
          storeId: shop.id,
          position,
          districts: zone.restOfCity ? [] : zone.districts,
          restOfCity: zone.restOfCity,
          city: zone.city,
          carrier: zone.carrier,
          carrierName: zone.carrierName,
          delay: zone.delay,
          feeXaf: zone.feeXaf,
        })),
      });
      return this.read(tx, shop.id, now);
    });
  }

  async putPickup(user: SessionUser, note: string | null, hours: PickupDayDto[], now = new Date()): Promise<SellerDeliveryDto> {
    checkHours(hours);
    return this.prisma.$transaction(async (tx) => {
      const shop = await ownApprovedShop(tx, user.id, forWrite);
      await tx.store.update({ where: { id: shop.id }, data: { pickupNote: note } });
      await tx.pickupHours.deleteMany({ where: { storeId: shop.id } });
      await tx.pickupHours.createMany({ data: hours.map((h) => ({ storeId: shop.id, weekday: h.weekday, opensAt: h.opensAt, closesAt: h.closesAt })) });
      return this.read(tx, shop.id, now);
    });
  }

  async putPause(user: SessionUser, pause: OrdersPauseDto | null, now = new Date()): Promise<SellerDeliveryDto> {
    if (pause) {
      const problem = pauseProblem(pause, now);
      if (problem) throw invalid(problem, 'pause.until', 'pauseDates');
    }
    return this.prisma.$transaction(async (tx) => {
      const shop = await ownApprovedShop(tx, user.id, forWrite);
      await tx.store.update({
        where: { id: shop.id },
        data: {
          ordersPausedFrom: pause ? new Date(`${pause.from}T00:00:00Z`) : null,
          ordersPausedUntil: pause ? new Date(`${pause.until}T00:00:00Z`) : null,
          ordersPausedNote: pause?.note ?? null,
        },
      });
      return this.read(tx, shop.id, now);
    });
  }

  private async read(tx: Prisma.TransactionClient, storeId: string, now: Date): Promise<SellerDeliveryDto> {
    const store = await tx.store.findUniqueOrThrow({
      where: { id: storeId },
      select: {
        address: true,
        district: true,
        city: true,
        pickupNote: true,
        ordersPausedFrom: true,
        ordersPausedUntil: true,
        ordersPausedNote: true,
        deliveryZones: { select: ZONE_COLUMNS, orderBy: { position: 'asc' } },
        pickupHours: { select: { weekday: true, opensAt: true, closesAt: true }, orderBy: { weekday: 'asc' } },
      },
    });
    const until = store.ordersPausedUntil ? dateOf(store.ordersPausedUntil) : null;
    // A pause already over is no pause any more.
    const pause =
      store.ordersPausedFrom && until && until >= inDouala(now).date ? { from: dateOf(store.ordersPausedFrom), until, note: store.ordersPausedNote } : null;
    return {
      zones: store.deliveryZones.map((z: ZoneRow) => ({ ...z })),
      address: store.address,
      district: store.district,
      city: store.city,
      pickupNote: store.pickupNote,
      hours: store.pickupHours,
      pause,
    };
  }
}
