# Plan — Story 12-03

## Implementation Context

Likely files:
- `apps/web/messages/{en,fr}.json`, `apps/web/i18n/request.ts`, `apps/web/lib/client-messages.ts` (`PENDING_EN_NAMESPACES` removed);
- `packages/shared/src/{format,format.test,index}.ts`;
- the formatting call sites listed in R3; the hard-coded strings of R2 (grep `[éèàùçêô]` outside comments and tests);
- `generateMetadata` of the public pages under `app/[locale]/(reader)/*`;
- `apps/web/__tests__/*` that assert French text: run them for `fr` (unchanged) and add `en` cases where a screen gains English.

Search anchors: `toLocale`, `Intl.`, `formatXaf`, `xafDigits`, `generateMetadata`, `PENDING_EN_NAMESPACES`.

Execution mode: `STANDARD` (copy and formatting; no API contract, no migration). Scout pre-step: `no`.

Avoid: the `errors` / `validation` namespaces (12-02) and `translation` (12-04); renaming any key (other branches use them).

Validation focus: no French on `/en` screens; formats pinned to `Africa/Douala`; both widths hold.

## Technical Notes

- Translate namespace by namespace following `CLIENT_NAMESPACES` zones, so each zone is checked in the browser once.
- `formatPrice` keeps `formatXaf` for `fr` so no French snapshot changes.

## Decisions

- **English money « 7,500 FCFA »**, French unchanged « 7 500 F » (owner can change it in the human review).
- **hreflang on prefixed URLs only** — owner, 2026-12-11 (`localePrefix: "always"`): `x-default` points to `/fr`.
- **Douala time everywhere**: the app has one country; the module takes no time-zone argument until a second country exists.

## Test Plan

- `packages/shared` unit: every format in both locales, DST-free UTC+1, plural edge (1 copy / 2 copies).
- Web Vitest: a sample per zone rendered with `en` messages shows no French marker; metadata alternates.
- Browser: `cdt` at 390 and 1440 px on each zone in `/en`.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | no French on `/en` zones | `apps/web/__tests__/english-zones.test.tsx::each zone renders without French markers`; `cdt` |
| 2 | price per locale | `packages/shared/src/format.test.ts::formatPrice fr and en` |
| 3 | Douala date/time | `packages/shared/src/format.test.ts::formatDateTime pins Africa/Douala` |
| 4 | emails use the module | `apps/api/src/common/mail/templates.spec.ts::dates through formatDate` |
| 5 | hreflang and canonical | `apps/web/__tests__/metadata.test.ts::book page alternates and canonical` |
| 6 | registry gone, keys complete | `apps/web/__tests__/client-messages.test.ts::every fr key exists in en` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; copy and formatting only.
