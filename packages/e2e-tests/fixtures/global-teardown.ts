import { cleanupRemote } from "./remote-cleanup";
import { journeyDatabaseUrl, PREPARED } from "./remote-mode";

/**
 * Remote mode only (story 13-07): after the journeys, passed or not, the preview gets back what they
 * borrowed. `E2E_KEEP_ACCOUNTS=1` keeps the run's signed-in accounts for a walk by hand; run
 * `test:e2e:preview:cleanup` afterwards. Playwright runs this even when the global setup threw:
 * nothing is done unless that setup was let in (`PREPARED`).
 */
export default async function globalTeardown(): Promise<void> {
  if (process.env[PREPARED] !== "1") return;
  if (process.env.E2E_KEEP_ACCOUNTS === "1") {
    process.stdout.write("e2e: comptes gardés sur la préview ; les rendre inutilisables avec test:e2e:preview:cleanup\n");
    return;
  }
  await cleanupRemote(journeyDatabaseUrl());
}
