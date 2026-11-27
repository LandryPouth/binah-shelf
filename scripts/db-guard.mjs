#!/usr/bin/env node
/**
 * db-guard — refuse d'exécuter une commande db:* si la cible n'est pas la base
 * locale de dev.
 *
 * `db:migrate` / `db:seed` / `db:reset` ciblent ce que DATABASE_URL et
 * DIRECT_URL résolvent (env réelle d'abord, puis `apps/api/.env`). Si l'une des
 * deux pointe ailleurs que localhost, la commande pourrait toucher la base
 * de production — en particulier `db:reset` qui la vide sans
 * confirmation (`--force`).
 *
 * Ce garde-fou vérifie les deux variables et sort en erreur si un hôte n'est
 * pas local. Rien de légitime n'est bloqué : la prod déploie hors de ces
 * scripts (la Start Command Render appelle `npx prisma migrate deploy` et
 * `npm run seed` directement, voir docs/deployment.md).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const API_ENV = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'api', '.env');

// Hôtes locaux — même liste que `packages/e2e-tests/fixtures/host-guard.ts` :
// loopback + les noms de service du `compose.yaml` racine (`postgres`, container
// `binah-postgres`). Garder les deux listes synchronisées.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', 'postgres', 'binah-postgres']);

// Même résolution que Prisma/dotenv : la variable d'env réelle prime sur la
// ligne du fichier `apps/api/.env` (fichier gitignoré, lu ici pour vérification).
function readEnvVar(key) {
  if (process.env[key]) return process.env[key];
  let raw = '';
  try {
    raw = readFileSync(API_ENV, 'utf8');
  } catch {
    return undefined;
  }
  for (const line of raw.split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq === -1 || t.slice(0, eq).trim() !== key) continue;
    let value = t.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    return value;
  }
  return undefined;
}

let failed = false;

for (const [name, url] of [
  ['DATABASE_URL', readEnvVar('DATABASE_URL')],
  ['DIRECT_URL', readEnvVar('DIRECT_URL')],
]) {
  if (!url) {
    console.error(`db-guard: ${name} introuvable (env ou ${API_ENV}).`);
    failed = true;
    continue;
  }
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    console.error(`db-guard: ${name} illisible : « ${url} »`);
    failed = true;
    continue;
  }
  if (!LOCAL_HOSTS.has(host)) {
    console.error(
      `db-guard: refusé — ${name} pointe vers « ${host} » (non local).\n` +
        `Cette commande ne doit cibler que la base de dev locale (localhost:5433).\n` +
        `Vérifie apps/api/.env et le README.`,
    );
    failed = true;
  }
}

if (failed) {
  console.error('db-guard: aucune commande db:* n’a été lancée.');
  process.exit(1);
}

console.log('db-guard: DATABASE_URL / DIRECT_URL locales (ok).');
