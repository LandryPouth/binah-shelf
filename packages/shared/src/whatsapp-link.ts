/**
 * A `wa.me` link (story 11-08, owner's decision of 12/12/2026: no chat in Binah, WhatsApp opens
 * on the person's own device once the shop has accepted the order). The number comes from the
 * API only (E.164 or its digits); the text is a next-intl message, encoded here. Binah sends and
 * stores nothing.
 */

/** E.164 allows 8 to 15 digits after the country code's `+`. */
const DIGITS = /^\d{8,15}$/;

/** The digits WhatsApp wants (« 237699123456 ») of an E.164 number, or null when it is not one. */
export function whatsAppDigits(phone: string): string | null {
  if (!/^\+?[\d\s]+$/.test(phone)) return null;
  const digits = phone.replace(/\D/g, '');
  return DIGITS.test(digits) ? digits : null;
}

/** `https://wa.me/<digits>?text=<encoded text>`; throws on a number that is not one (a caller bug). */
export function whatsAppLink(phone: string, text: string): string {
  const digits = whatsAppDigits(phone);
  if (!digits) throw new Error('whatsAppLink: not a phone number');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
