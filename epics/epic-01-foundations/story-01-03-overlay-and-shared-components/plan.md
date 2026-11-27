# Plan — Story 01-03

## Implementation Context

Likely files: `packages/ui/src/components/{overlay,alert-overlay,tap-row,book-cover,match-pill,rail,bento,glass-bar}.tsx` + tests, `packages/ui/src/hooks/use-is-mobile.ts`, `apps/web/app/(dev)/design/page.tsx`.

Sources: `docs/design/maquette/binah.css` (V2 MINIMAL block, `.cov`), the `.dc.html` of each board in `## UX`, `~/dev/saas/bethl/packages/ui/src/components/{dialog,drawer,alert-dialog}.tsx` (shadcn primitives to reuse).

Execution mode: `STANDARD`. Scout pre-step: `no`.

Avoid: a second overlay implementation; feature logic inside these components.

## Decisions

- Mode chosen by `useIsDesktop()` (`packages/ui/src/hooks/use-is-desktop.ts`): `useSyncExternalStore` on `matchMedia('(min-width: 701px)')`, the same breakpoint as the `desktop:` variant. The server snapshot is mobile (`false`): an overlay is closed at first paint, so there is nothing to hide; the first client render matches the server, then switches. Alternative rejected: rendering both and hiding one with CSS (two focus traps, two portals).
- vaul for the drawer, as shadcn's Drawer. `autoFocus` on the Drawer so focus enters the sheet (vaul does not by default).
- Mode switch on resize while open: the Dialog/Drawer subtree remounts; the open state lives in the caller, so nothing is lost (tested). Local state *inside* the content (an unsaved field) would reset — acceptable for this foundation, noted for feature stories.
- Focus return: the overlays are controlled with no Radix trigger, so Radix had nothing to return focus to. `useReturnFocus` remembers the focused element when the overlay opens and focuses it again on close (`onCloseAutoFocus` prevented). Shared by `Overlay` and `AlertOverlay`.
- Copy: `packages/ui` holds no French text. Every visible label (`closeLabel`, `cancelLabel`, `confirmLabel`, `MatchPill.label`) is a required prop, filled by the app from its `next-intl` messages. The `/design` gallery is dev-only sample content from the boards, so it does not add messages to `fr.json`.
- **AlertOverlay on mobile is a bottom drawer (2026-11-27, user decision, relayed by the coordinator).** Rule: on mobile (≤ 700 px) no centred modal at all, confirmations included. `AlertOverlay` is a vaul Drawer with `role="alertdialog"` (focus trapped, handle, footer stacked full width in reverse order) at ≤ 700 px, and a centred shadcn `AlertDialog` above. Criterion 4 of `spec.md`, `RULES.md` (Design rules) and `docs/design/ui-rules.md` were amended in this story. The mockup board `Compte-deconnexion-mobile` still shows a centred alert: the rule wins over the board. On mobile the drawer closes on Escape/backdrop/drag like any drawer (= cancel, never confirm).
- Shadows: the mockup's shadows are tokens (`hairline`, `raised`, `bar`, `dialog`, `tile`, `tile-hover`, `cover`, `line`) and Tailwind's defaults are reset (`--shadow-*: initial`, also inset/drop/text shadows), so `shadow-md` no longer exists and cannot slip back in.
- Radii: buttons use `radius-button` (16 px, per `tokens.md`) although the mockup's `.btn` is a pill — kept the documented token, flagged below.
- Tiles: `ink` tile = `accent-deep` + `paper` text, `sky` tile = `accent-soft` (tokens) — the mockup uses `--ink` and a raw `#EAF1FA`.
- Generated covers: palette and motif derive from a hash of the title (same book, same cover everywhere), tokens only (illustration colours allowed on covers by `tokens.md`).
- Reduced motion (review round 1, 2026-11-27): one `@media (prefers-reduced-motion: reduce)` block in `tokens.css` stops every `animate-bs-*` class (variants included, by `[class*="animate-bs-"]`), vaul's injected slide (`[data-vaul-drawer]`, `[data-vaul-overlay]`) and shadcn's exit animations (`[data-slot$="-content"]`, `[data-slot$="-overlay"]`); vaul closes on a timer, so closing still works.
- **Drawer close button for keyboards and screen readers (2026-11-28, orchestrator decision on review round 2 P2-E).** A screen reader on a phone cannot drag the handle nor reach the backdrop, and VoiceOver does not send Escape reliably. In drawer mode `Overlay` renders a `DrawerClose` with `closeLabel`, last in the tab order, `sr-only` until it is focused (then a 44 px pill, top right). AC1 is amended from « no close button » to « no visible close button ». The web label is `overlay.close` (« Fermer ») in `fr.json`.

### From 01-02 review (to do in this story)

- [x] Shadows: Tailwind's default shadows are still live (`shadow-md` in `packages/ui/src/components/popover.tsx` and `select.tsx`, `shadow-sm` in `tabs.tsx`, all `rgb(0 0 0 / 0.1)`). Add the mockup's shadow tokens (`docs/design/maquette/binah.css:49-68` and `:344`) to `tokens.css` and `tokens.md`, reset the defaults (`--shadow-*: initial`), and move the components to them.
- [x] Radii: `--radius` derives from `radius-field` (14 px), so `rounded-lg` is 14 px where buttons need `radius-button` (16 px) and `rounded-xl` is 19.6 px where dialogs need `radius-dialog` (22 px). Map the overlay, dialog, drawer and button radii to the named tokens.

## Test Plan

- Vitest + Testing Library: each criterion with `matchMedia` mocked at 390 and 1440.
- Gallery checked by hand with `cdt` at both widths; gaps written in Result.

## Acceptance Traceability

| Criterion | Proof |
| --- | --- |
| 1. drawer at 390 (handle, no visible close button) | `packages/ui/src/components/overlay.test.tsx::renders drawer on mobile`, `::drawer close button is reachable by keyboard and closes` |
| 2. dialog at 1440 (close button) | `packages/ui/src/components/overlay.test.tsx::renders dialog on desktop` |
| 3. Escape / backdrop close + focus return | `packages/ui/src/components/overlay.test.tsx::escape and backdrop close and restore focus` (390 and 1440 px) |
| 4. AlertOverlay at 390 = bottom drawer, `role="alertdialog"` (amended 2026-11-27) | `packages/ui/src/components/alert-overlay.test.tsx::bottom drawer with alertdialog role at mobile width` |
| 5. TapRow Enter/Space | `packages/ui/src/components/tap-row.test.tsx::enter and space activate` |
| 6. generated cover shows the title | `packages/ui/src/components/book-cover.test.tsx::generated cover shows title` |
| 7. `/design` 404 in production | `apps/web/__tests__/dev-routes.test.ts::design route hidden in production` — also checked outside verify: `next build` + `next start -p 3103`, `/design` → 404, `/` → 200 |

## Review findings

### Round 1 — FAIL (2 P1, 6 P2), fresh subagent reviewer, 2026-11-27

Validation run by the reviewer: typecheck, test (ui 28, web 10, shared 5, api 7, scripts), lint, lint:deps — all exit 0. Mutations in a sandbox copy.

- **P1-1** `alert-overlay.test.tsx:77-87` — the mobile test named "cancel closes, confirm runs the action and closes" only clicks « Rester ». Mutations removing `onConfirm()` or `onOpenChange(false)` in the mobile branch (`alert-overlay.tsx:95-101`) survive: at 390 px a confirmation could do nothing with CI green. Fix: click confirm in the drawer, assert `onConfirm` once, closed state, focus back on the trigger.
- **P1-2** spec Edge Cases demand no slide/pop under `prefers-reduced-motion`; vaul's injected `[data-vaul-drawer]` transition/keyframes and shadcn's `data-closed:animate-out fade-out-0 zoom-out-95` stay active (only `.animate-bs-*` was covered, `tokens.css:95-101`). Fix: a reduced-motion rule on `[data-vaul-drawer]`, `[data-vaul-overlay]`, `[data-slot$="-content"]`, `[data-slot$="-overlay"]`.
- **P2-1** `dialog.tsx:74-78` — the desktop close button is 28 px (`icon-sm`), under the 44 px target; a 768 px tablet gets the dialog by finger. Fix: `size-11`.
- **P2-2** the `/design` route answers 404 in production, but its client chunk (gallery, 178 KB) is still built and downloadable. Fix: exclude the route from the production build (`page.dev.tsx` + `pageExtensions` by NODE_ENV); the AC7 test only stubs NODE_ENV.
- **P2-3** `lint:tokens` misses `shadow-(--x)`, `bg-(--x)`, `font-(family-name:--x)`, the `style={{ boxShadow }}` shorthand and raw radii `rounded-[18px]`; new raw radii in `bento.tsx:41`, `book-cover.tsx:57`, and the `radius-cover` token (4 px) is wrong and unused. Fix: radius tokens + the rules in `scripts/check-tokens.mjs`.
- **P2-4** `bento.tsx:67` — `TileLabel` finds the ink tile through `group-[.bg-accent-deep]/tile`, and the link branch has no `data-slot` / `data-variant`. Fix: `data-variant` on both branches, `group-data-[variant=ink]/tile:`.
- **P2-5** `overlay.tsx:68-84` and `alert-overlay.tsx:80-93` repeat the drawer shell classes. Two copies: allowed by the rule of three; extract on a third.
- **P2-6** minor surviving mutations: `event.preventDefault()` in `use-return-focus.ts` (no effect in jsdom); the generated cover's title can turn `aria-hidden` without a failing test (test uses `getByText`, not the accessible name).

Orchestrator decision: fix P1-1, P1-2, P2-1, P2-2, P2-3, P2-4, P2-6 (cover name); P2-5 left as is (rule of three); P2-6 preventDefault left (browser-only behaviour, checked in Chrome).

Fixed: a5f8c5d (P1-1 mobile confirm test, P1-2 reduced-motion rule + `src/styles/reduced-motion.test.ts`, P2-1 close button `size-11`), fcfd036 (P2-3 tokens `radius-tile`, `radius-cover` 5 px, `radius-cover-spine`, `radius-check`; check-tokens rules `radius`, `css-variable`, `boxShadow` shorthand; P2-4 `data-variant` on both tile branches; P2-6 cover title/author outside `aria-hidden`), 88c39f8 (P2-2 `/design` is `page.dev.tsx`, a route only outside production via `pageExtensions`; real `next build` lists no `/design` and no chunk contains the gallery; `next dev` still serves it, 200). Each fix fails its test when reverted. P2-5 and the jsdom-only `preventDefault` stay as decided above.

### Round 2 — PASS (0 P0/P1, 5 P2), fresh subagent reviewer, 2026-11-28

Validation run by the reviewer at ba971ed: typecheck, test (ui 34, web 11, shared 5, api 74+18, scripts), lint (check-tokens, api:check), lint:deps — all exit 0. Every round-1 finding verified fixed and held by a test that fails under mutation (sandbox copy without `.git`).

- **P2-A** `apps/web/next.config.ts:8` — the mutation `pageExtensions("development")` survived every web test; only `notFound()` would still guard the gallery. Fix: a test imports `next.config.ts` under `NODE_ENV=production`.
- **P2-B** `scripts/check-tokens.mjs:85-103` — still passed: `bg-[var(--x)]`, `divide-(--x)`, `ring-offset-(--x)`, `inset-ring-(--x)`, `text-shadow-(--x)`, `!bg-(--x)`, `rounded-[.5rem]`, `borderRadius: ".5rem"`, `rounded-[var(--r)]`.
- **P2-C** `tokens.css:94-99` — `.animate-bs-*` does not match variant classes (`data-open:animate-bs-pop`); future uses would animate under reduced motion. Fix: `[class*="animate-bs-"]`.
- **P2-D** stale docs: the « vaul slide still runs under reduced motion » gap in `tasks.md` Result and `plan.md` Decisions.
- **P2-E** a mobile `Overlay` without footer has no accessible close on a touch screen with a screen reader (no close button by AC1, backdrop not focusable, drag not accessible, Escape unreliable on VoiceOver). Product decision.

Orchestrator decision: fix all five; P2-E = an `sr-only` close button in drawer mode, visible on focus, AC1 amended (see Decisions).

Fixed: 447d84b (P2-A test on `next.config.ts`, P2-B `DESIGN_UTILITY` prefixes + `!` + decimal radii + non-token `var()` in arbitrary values, P2-C), and the P2-D/P2-E commit that follows. Each fix fails its test when reverted (mutations run: `pageExtensions("development")`, `.animate-bs-pop` selector, `check-tokens.mjs` reverted, `DrawerClose` removed).

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the branch; no data.
