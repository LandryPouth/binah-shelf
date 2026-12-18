/*
 * Imported first by `main.ts` (story 13-01): ES modules evaluate in import order, so a production
 * start missing a variable stops here, naming every one of them, before any other module reads
 * the environment and throws on the first it lacks.
 */
import { startupRefusal } from './env.js';

const refusal = startupRefusal(process.env);
if (refusal) {
  console.error(refusal);
  process.exit(1);
}
