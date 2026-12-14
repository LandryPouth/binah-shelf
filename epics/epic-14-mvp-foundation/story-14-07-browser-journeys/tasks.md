# Tasks — Story 14-07

## Status: done

## Pre-Implementation

- [x] Stories 14-01 to 14-05 and epic 07 landed on `develop`
- [x] Read this story's `spec.md`, `plan.md`, the epic index (Porting rules) and the bethl sources

## Implementation

- [x] Port fixture specs (red), then fixtures, config, own `binah_e2e` database
- [x] Three journeys at 390/1440 px, fr (+ en for journey 1)
- [x] Nightly workflow; ignore reports

## Validation

- [x] Typecheck, lint, unit tests green via `heavy`
- [ ] Local E2E run green under `heavy` (done, 7 passed); workflow dispatched once

## Human to-do

- [ ] (before: next-story) After the merge, dispatch « E2E journeys » once on `develop` (Actions → workflow_dispatch) and paste the run URL in `## Result`: criterion 3 is not proven until then (no push from the run).
- [ ] (before: later) Optional: `pnpm --filter @binah/e2e-tests exec playwright install chromium` on this machine, to run the journeys without `E2E_CHROMIUM`.

## Result

- Local journeys (2026-12-13, `heavy pnpm run test:e2e`, `E2E_CHROMIUM` = installed headless shell rev 1223, ports from env): **7 passed (2.2m)**, fr-390 ×3, fr-1440 ×3, en-390 journey 1; servers gone after the run (no `next dev` / `dist/main.js` left on the ports).
- After review round 1 (2026-12-13, `heavy pnpm run test:e2e:web`, same Chromium, ports 8287/3287): first rerun 4 passed / 3 failed — at 390 px the tab bar's cart link stayed off screen (the bar steps aside while scrolled down, `data-bars-hidden`); the journey now scrolls back to the top and requires the link on screen before the click. Second rerun: **7 passed (7.3m)**, journey 2 accepting from the desk at both widths; ports free after.
- Criterion 1 run: `DATABASE_URL=postgresql://u:…@db.example.com:5432/binah pnpm --filter @binah/e2e-tests test:e2e` → exit 1, « Suite E2E refusée : la base cible « db.example.com » (hôte non local)… », nothing written, password not printed.
- Criterion 4: `binah_e2e` is its own database (created if missing, migrate deploy + seed, never reset); the guard refuses `binah_test` and the dev database (unit specs).
- Criterion 3: workflow written, not dispatched (see Human to-do).
- Fixture unit specs: 34 passed.

### Rollback Notes
- Closing verify (2026-12-13, `heavy ai-flow verify`): passed, run `.coding-flow/runs/2026-12-13T15-12-15-754Z-verify.json`; warning: criterion 3 open (workflow dispatch on `develop` after merge, Actions blocked by billing), accepted in the review capture.
