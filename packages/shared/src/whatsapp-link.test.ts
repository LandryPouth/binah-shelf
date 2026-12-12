import { describe, expect, it } from 'vitest';
import { CONTACT_OPEN_STATUSES, ORDER_STATUSES } from './orders.ts';
import { whatsAppDigits, whatsAppLink } from './whatsapp-link.ts';

describe('whatsAppLink (story 11-08): a wa.me link the person opens on their own device', () => {
  it('wa.me digits and encoded text', () => {
    const href = whatsAppLink('237699123456', 'Bonjour Page 237, c’est Aïcha pour la commande BNH-1212-0001 ? & #');
    expect(href).toBe(
      `https://wa.me/237699123456?text=${encodeURIComponent('Bonjour Page 237, c’est Aïcha pour la commande BNH-1212-0001 ? & #')}`,
    );
    const url = new URL(href);
    expect(url.origin).toBe('https://wa.me');
    expect(url.pathname).toBe('/237699123456');
    expect(url.searchParams.get('text')).toBe('Bonjour Page 237, c’est Aïcha pour la commande BNH-1212-0001 ? & #');
  });

  it('keeps only the digits of an E.164 number: the + and spaces dropped', () => {
    expect(whatsAppDigits('+237699123456')).toBe('237699123456');
    expect(whatsAppDigits('+237 6 99 12 34 56')).toBe('237699123456');
    expect(whatsAppLink('+237699123456', 'x')).toBe('https://wa.me/237699123456?text=x');
  });

  it('refuses anything that is not a phone number: no link at all', () => {
    for (const bad of ['', '+', 'abc', '12', '2376991234567890123', 'javascript:alert(1)']) expect(whatsAppDigits(bad)).toBeNull();
    expect(() => whatsAppLink('', 'x')).toThrow();
  });
});

describe('CONTACT_OPEN_STATUSES (mirror of the API’s contactOpen, for wording only)', () => {
  it('is ACCEPTED and READY_FOR_HANDOVER, of every status', () => {
    expect(ORDER_STATUSES.filter((status) => CONTACT_OPEN_STATUSES.includes(status))).toEqual(['ACCEPTED', 'READY_FOR_HANDOVER']);
  });
});
