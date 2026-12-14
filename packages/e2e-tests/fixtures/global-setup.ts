import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { request } from "@playwright/test";
import { accountRoleSql, ownedShopSql, topUpStockSql, withE2eDb } from "./db-sql";
import { assertE2eDatabase } from "./e2e-env";
import { accountEmail, accounts, authState, BOOK, type AccountName, urls } from "./test-data";

/**
 * After both servers answer (story 14-07): this run's accounts, their roles, the seller's shop and
 * enough stock, then one signed-in state per account. Every step is idempotent or new.
 *
 * The accounts are registered through the API, then looked up in `binah_e2e`: if the API were
 * connected to another database (an env that did not take), they would be missing there and the
 * suite stops before any journey writes.
 */
export default async function globalSetup(): Promise<void> {
  const databaseUrl = assertE2eDatabase();
  const run = `${Date.now().toString(36)}${randomBytes(3).toString("hex")}`;
  // Lives in this process only: the journeys use the saved cookies, never the password.
  const password = randomBytes(18).toString("base64url");
  const names = Object.keys(accounts) as AccountName[];
  const email = (name: AccountName) => accountEmail(name, run);

  const api = await request.newContext({ baseURL: urls.api, extraHTTPHeaders: { origin: urls.web } });
  try {
    for (const name of names) {
      const response = await api.post("/v1/auth/register", {
        data: { email: email(name), password, name: accounts[name].name, locale: "fr" },
      });
      if (!response.ok()) throw new Error(`e2e: inscription de ${name} refusée (${response.status()}) : ${await response.text()}`);
    }
  } finally {
    await api.dispose();
  }

  await withE2eDb(databaseUrl, async (db) => {
    const emails = names.map(email);
    const found = await db.query('SELECT email FROM "User" WHERE email = ANY($1)', [emails]);
    if (found.rowCount !== emails.length) {
      throw new Error(
        "e2e: l’API n’écrit pas dans binah_e2e (comptes introuvables). Un serveur de dev déjà lancé, ou une DATABASE_URL qui n’a pas pris ?",
      );
    }
    for (const name of names) await db.query(accountRoleSql(email(name), accounts[name].role));
    await db.query(ownedShopSql({ shop: BOOK.shop, sellerEmail: email("seller"), adminEmail: email("admin") }));
    const owned = await db.query(
      'SELECT 1 FROM "Store" s JOIN "User" u ON u.id = s."ownerId" WHERE s.slug = $1 AND u.email = $2 AND s.status = \'APPROVED\'',
      [BOOK.shop, email("seller")],
    );
    if (owned.rowCount !== 1) throw new Error(`e2e: la boutique ${BOOK.shop} n’appartient pas au compte vendeur.`);
    await db.query(topUpStockSql({ book: BOOK.slug, shop: BOOK.shop, free: 20 }));
  });

  // Signed in through the web's own origin (`/api/v1`), as the browser does; roles are read at sign-in.
  for (const name of names) {
    const web = await request.newContext({ baseURL: urls.web, extraHTTPHeaders: { origin: urls.web } });
    try {
      const response = await web.post("/api/v1/auth/login", { data: { email: email(name), password } });
      if (!response.ok()) throw new Error(`e2e: connexion de ${name} refusée (${response.status()}) : ${await response.text()}`);
      const path = authState(name);
      mkdirSync(dirname(path), { recursive: true });
      await web.storageState({ path });
    } finally {
      await web.dispose();
    }
  }
}
