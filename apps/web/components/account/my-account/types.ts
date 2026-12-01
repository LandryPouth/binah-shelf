/** What `/account` shows, read on the server with the visitor's cookies (story 02-06). */
export type SocialProvider = "google" | "facebook";

export type AccountProfile = {
  name: string;
  email: string;
  emailVerified: boolean;
  hasPassword: boolean;
  providers: SocialProvider[];
  /** « mars 2026 », formatted on the server. */
  memberSince: string;
};

export type AccountDevice = {
  id: string;
  /** « Chrome · Android »; null: « Appareil inconnu ». */
  device: string | null;
  /** « il y a 3 jours », formatted on the server; null: just now. */
  lastUsed: string | null;
  current: boolean;
};

/** The overlays of the page; one open at a time. */
export type AccountOverlay =
  | "name"
  | "password"
  | "delete"
  | "signOut"
  | "security"
  | "addresses"
  | "payment"
  | "notifications";

export const SOON_SECTIONS = ["addresses", "payment", "notifications"] as const;
export type SoonSection = (typeof SOON_SECTIONS)[number];
