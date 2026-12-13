/**
 * « Toujours bloqué ? » of `/help` (story 10-01): the team's WhatsApp and phone, read on the
 * server from `SUPPORT_WHATSAPP`, `SUPPORT_PHONE` and `SUPPORT_HOURS`. A number is kept only
 * in international form: a leading `+` and 8 to 15 digits (spaces, dots, dashes allowed), since a
 * local number would make `wa.me` and `tel:` point to another country; the hours only
 * as `8-20` (opening and closing hour), so each language says them its own way. Anything else
 * reads as missing: the page then says « Contact bientôt disponible », never a broken link.
 */
export type SupportContact = {
  whatsapp: { href: string; display: string } | null;
  phone: { href: string; display: string } | null;
  hours: { from: number; to: number } | null;
};

function number(raw: string | undefined): { digits: string; display: string } | null {
  const display = raw?.trim() ?? "";
  if (!/^\+[\d\s.-]+$/.test(display)) return null;
  const digits = display.replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 15 ? { digits, display } : null;
}

function hours(raw: string | undefined): SupportContact["hours"] {
  const match = /^\s*(\d{1,2})\s*-\s*(\d{1,2})\s*$/.exec(raw ?? "");
  if (!match) return null;
  const from = Number(match[1]);
  const to = Number(match[2]);
  return from < to && to <= 24 ? { from, to } : null;
}

export function readSupportContact(env: Record<string, string | undefined> = process.env): SupportContact {
  const whatsapp = number(env.SUPPORT_WHATSAPP);
  const phone = number(env.SUPPORT_PHONE);
  return {
    whatsapp: whatsapp ? { href: `https://wa.me/${whatsapp.digits}`, display: whatsapp.display } : null,
    phone: phone ? { href: `tel:+${phone.digits}`, display: phone.display } : null,
    hours: hours(env.SUPPORT_HOURS),
  };
}
