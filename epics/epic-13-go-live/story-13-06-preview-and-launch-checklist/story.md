# Story 13-06 — Preview de bout en bout et checklist de lancement

## Status: planned

Mode: **STANDARD** (docs, a seed for the preview, running existing journeys). Scout: no. Starts once **13-01 to 13-05** and **14-07** have landed.

- **`docs/launch-checklist.md`** (fr), the single list the owner follows to launch: every open `## Human to-do` of every epic (read from the story files, not from memory), `before: deploy` first, grouped Juridique · Comptes et sécurité · Infrastructure · Emails · WhatsApp · Paiement (open until epic 08) · Données · Lancement, each line naming its story and who acts (« toi », « run sur ton accord »). A script `tools/launch-checklist.mjs` regenerates the « À faire » part from the stories so it never drifts; a test fails when a story's open to-do is missing from the checklist.
- **Preview end to end**: the run deploys `develop` to the preview (13-01), seeds it, sets its DSN and monitors (13-05), and runs 14-07's browser journeys against the preview URL (variable `JOURNEYS_BASE_URL`); then checks by hand with `cdt` at 390 px and 1440 px in `/fr` and `/en`: sign-up with terms (13-03), search, book page, cart, checkout (payment step shows « bientôt » until epic 08), the shop's parcel and handover code (09-01), a dispute (09-04), the admin guichet. Findings become fixes in their own PRs, not in this story.
- **Guide dry run**: the run follows `docs/deployment.md` step by step on the preview and corrects every step that was wrong or missing.
- **Production**: not done by the run. The checklist ends with « Mise en production » steps for the owner (or the run on his explicit go): production variables, `migrate deploy`, first deploy, domain and TLS, Resend DNS, monitors, a smoke test list.

Files: `docs/launch-checklist.md`, `tools/launch-checklist.mjs` (+ test), the journeys' base-URL variable (14-07's config), preview seed adjustments.
Anchors: `## Human to-do` in `epics/*/story-*/{tasks,story}.md`, 14-07's workflow.
Avoid: any production action; secrets in the checklist.

## Acceptance Criteria

- [ ] Given every story file, When `tools/launch-checklist.mjs --check` runs in the tests, Then every open `## Human to-do` line appears in `docs/launch-checklist.md` with its story, `before: deploy` lines first.
- [ ] Given the preview, When 14-07's journeys run against it, Then they pass (proof: run link in `## Result`).
- [ ] Given the preview at 390 px and 1440 px in `/fr` and `/en`, When the run walks the listed flows with `cdt`, Then no console error, no CSP violation, and each flow ends as expected (findings listed in `## Result` with their fix PRs).
- [ ] Given `docs/deployment.md` after the dry run, When followed on a fresh preview, Then no step is missing (the run's notes in `## Result`).

## Commands

```
pnpm run lint
pnpm run test
```

## Human to-do

- [ ] (before: deploy) Read `docs/launch-checklist.md` and give the go for each production step.

## Result

### Rollback Notes

- Docs and a script only.
