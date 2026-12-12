import { Injectable } from '@nestjs/common';
import { CartService } from '../cart/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { checkoutOptions, type CheckoutDeliveryOptions } from '../shops/public/index.js';
import type { CheckoutDto, CheckoutOptionsDto } from './checkout.dto.js';
import { savedAddresses } from './delivery-addresses.js';
import { MODE_OF_CARRIER, slotKey, slotLabel, zoneLabel } from './handover-choice.js';

/**
 * The options as the reader reads them (`GET /v1/checkout` and the details of 409
 * HANDOVER_CHANGED): each zone's id, mode, words and fee, never its carrier's name.
 */
export function optionsDto(options: CheckoutDeliveryOptions): CheckoutOptionsDto {
  return {
    zones: options.zones.map((zone) => ({
      id: zone.id,
      mode: MODE_OF_CARRIER[zone.carrier],
      label: zoneLabel(zone),
      districts: zone.districts,
      restOfCity: zone.restOfCity,
      city: zone.city,
      delay: zone.delay,
      feeXaf: zone.feeXaf,
    })),
    pickup: {
      address: options.pickup.address,
      district: options.pickup.district,
      note: options.pickup.note,
      slots: options.pickup.slots.map((slot) => ({ key: slotKey(slot), label: slotLabel(slot), ...slot })),
    },
    paused: options.paused ? { until: options.paused.until, note: options.paused.note } : null,
  };
}

/** `GET /v1/checkout` (story 07-04): keyed on the session's user, never on an id from the request. */
@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cart: CartService,
  ) {}

  async read(userId: string, now: Date = new Date()): Promise<CheckoutDto> {
    const [cart, lines, addresses] = await Promise.all([this.cart.read(userId), this.cart.linesIn(this.prisma, userId), savedAddresses(this.prisma, userId)]);
    const options = lines && cart.store ? await checkoutOptions(this.prisma, lines.storeId, now) : null;
    return { cart, options: options ? optionsDto(options) : null, addresses };
  }
}
