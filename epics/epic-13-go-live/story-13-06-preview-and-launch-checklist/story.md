# Story 13-06 — Checklist de lancement et répétition locale

## Status: in-progress

Mode: **STANDARD** (docs, a script and its test, the existing journeys run locally). Scout: no. Starts once **13-01 to 13-05** and **14-07** have landed.

The preview itself is story **13-07** (split of 30/12/2026): it waits for the owner's hosting accounts, this story does not.

- **`docs/launch-checklist.md`** (fr), the single list the owner follows to launch. `scripts/launch-checklist.mjs` reads every unticked line under `## Human to-do` in `epics/*/index.md` and `epics/*/story-*/{story,spec,tasks}.md`; `before: deploy` first, then the other tags, untagged last; lines are quoted as written; obsolete ones are ticked with a note in their story. A « Paiement » part stays open until epic 08, and the checklist ends with the « Mise en production » steps, done by the owner or by the run on his explicit go.
- **Guide against the code**: every step of `docs/deployment.md` is checked against the code and the configuration and corrected; a step that needs an account is marked not tried (13-07 tries it).
- **Local rehearsal**: 14-07's journeys run locally, then a `cdt` walk on a local production build (`next build && next start`, the CSP proof) at 390 px and 1440 px in `/fr` and `/en`: sign-up with terms (13-03), search, book page, cart, checkout (payment shows « bientôt », or the simulated payment once 08-01 is on develop), the shop's parcel and handover code (09-01), a dispute (09-04), the admin guichet. Parcel, code and dispute need a paid order: without epic 08, a database fixture. Findings become fixes in their own PRs, not in this story.
- **Production**: not done by the run.

Files: `docs/launch-checklist.md`, `scripts/launch-checklist.mjs` (+ test), `docs/deployment.md`, `docs/ops/`.
Anchors: `## Human to-do` in `epics/*/index.md` and `epics/*/story-*/{story,spec,tasks}.md`, 14-07's workflow.
Avoid: any production action; any hosting account; secrets, email addresses or phone numbers in the checklist.

## Acceptance Criteria

- [ ] Given every epic index and story file, When `scripts/launch-checklist.mjs --check` runs in the tests, Then every unticked `## Human to-do` line appears in `docs/launch-checklist.md` with its story, `before: deploy` lines first, then the other tags, untagged last.
- [ ] Given this repository, When 14-07's journeys run locally, Then they pass (proof: output in `## Result`).
- [ ] Given a local production build at 390 px and 1440 px in `/fr` and `/en`, When the run walks the listed flows with `cdt`, Then no console error, no CSP violation, and each flow ends as expected (findings listed in `## Result` with their fix PRs).
- [ ] Given `docs/deployment.md`, When each step is checked against the code and configuration, Then the wrong or missing ones are corrected and the steps needing an account are marked not tried (list in `## Result`).
- [ ] Given the guide and the checklist, When the owner reads them before a first launch, Then they cover: releasing `develop` to `main`, turning off Vercel's automatic production deploy, `prisma migrate resolve`, the publisher fields, MMGate as a production blocker once epic 08 is merged, and no demo seed or demo account on any public environment.

## Commands

```
pnpm run lint
pnpm run test
```

## Human to-do

- [ ] (before: deploy) Read `docs/launch-checklist.md` and give the go for each production step.

## Result

### Rollback Notes

- Docs and a script only: revert the commits.
