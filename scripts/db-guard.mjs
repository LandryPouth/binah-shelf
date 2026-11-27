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
 * pas local. DATABASE_URL est obligatoire ; DIRECT_URL n'est vérifiée que si
 * elle est définie. Rien de légitime n'est bloqué : la production déploiera
 * hors de ces scripts (epic 12).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const API_ENV = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'api', '.env');

// Hôtes locaux : loopback + les noms de service du `compose.yaml` racine
// (`postgres`, container `binah-postgres`).
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', 'postgres', 'binah-postgres']);

// Même résolution que Prisma/dotenv : la variable d'env réelle prime sur la
// ligne du fichier `apps/api/.env` (fichier gitignoré, lu ici pour vérification).
function readEnvVar(key, env, envFile) {
  if (env[key]) return env[key];
  let raw = '';
  try {
    raw = readFileSync(envFile, 'utf8');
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

/**
 * Les erreurs qui interdisent une commande db:* (liste vide = cible locale).
 * `envFile` n'est paramétrable que pour les tests ; la commande lit toujours `apps/api/.env`.
 */
export function checkDatabaseTargets(env = process.env, envFile = API_ENV) {
  const errors = [];
  for (const name of ['DATABASE_URL', 'DIRECT_URL']) {
    const url = readEnvVar(name, env, envFile);
    if (!url) {
      if (name === 'DATABASE_URL') errors.push(`db-guard: ${name} introuvable (env ou ${envFile}).`);
      continue;
    }
    let host;
    try {
      // WHATWG keeps the brackets of an IPv6 host (`[::1]`): compare it bare.
      host = new URL(url).hostname.replace(/^\[(.*)\]$/, '$1');
    } catch {
      errors.push(`db-guard: ${name} illisible.`);
      continue;
    }
    if (!LOCAL_HOSTS.has(host)) {
      errors.push(
        `db-guard: refusé — ${name} pointe vers « ${host} » (non local).\n` +
          `Cette commande ne doit cibler que la base de dev locale (localhost:5433).\n` +
          `Vérifie apps/api/.env et le README.`,
      );
    }
  }
  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const errors = checkDatabaseTargets();
  if (errors.length > 0) {
    for (const e of errors) console.error(e);
    console.error('db-guard: aucune commande db:* n’a été lancée.');
    process.exit(1);
  }
  console.log('db-guard: DATABASE_URL / DIRECT_URL locales (ok).');
}
