import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isRemoteMode, remoteTarget } from "./remote-mode";

/**
 * The journeys' accounts (story 14-07), new on every run: the global setup registers them through
 * the API with a random password kept in memory only, gives them their role, then saves their
 * signed-in cookies. Nothing to store, nothing to reset: a new reader has an empty cart.
 */
export const accounts = {
  reader: { name: "Lectrice E2E", role: "READER" },
  seller: { name: "Page 237 E2E", role: "SELLER" },
  admin: { name: "Admin E2E", role: "ADMIN" },
} as const;

/** `e2e.reader.<run>@binah.local`: one address per account and run. */
export const accountEmail = (name: keyof typeof accounts, run: string) => `e2e.${name}.${run}@binah.local`;

export type AccountName = keyof typeof accounts;

const AUTH_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", ".auth");

/** Where the global setup saves each account's signed-in cookies (git-ignored). */
export const authState = (name: AccountName) => join(AUTH_DIR, `${name}.json`);

/** The seed's book and shop the order journeys buy from. */
export const BOOK = { slug: "les-impatientes", title: "Les Impatientes", shop: "page-237", shopName: "Page 237" } as const;

export const ports = {
  api: Number(process.env.E2E_API_PORT ?? 8187),
  web: Number(process.env.E2E_WEB_PORT ?? 3187),
};

/** The servers the journeys talk to: the ones the config starts, or the preview's in remote mode. */
export const urls: { api: string; web: string } = isRemoteMode()
  ? remoteTarget()
  : { api: `http://127.0.0.1:${ports.api}`, web: `http://127.0.0.1:${ports.web}` };
