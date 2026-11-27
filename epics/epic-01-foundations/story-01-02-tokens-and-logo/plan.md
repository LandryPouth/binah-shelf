# Plan — Story 01-02

## Implementation Context

Likely files: `packages/ui/src/styles/{tokens.css,globals.css}`, `packages/ui/src/components/logo.tsx`, `packages/ui/src/components/logo.test.tsx`, `apps/web/app/layout.tsx`, `apps/web/app/{icon.svg,apple-icon.png}`, `scripts/check-tokens.mjs`, root `package.json` (`lint:tokens`).

Sources: `docs/design/tokens.md`, `docs/design/maquette/binah.css` (`:root`, V2 MINIMAL), `docs/design/brand/*.svg`, `docs/design/brand/marks.py` (geometry), `~/dev/saas/bethl/packages/ui/src/styles/globals.css` (shadcn variable layout to mirror).

Execution mode: `STANDARD`. Scout pre-step: `no`.

Avoid: copying BeThl's colours or fonts; editing generated shadcn primitives beyond their theme variables.

## Decisions

- Role names, not the mockup's historical names (`laterite`, `mangue`…).
- The drift check is a small Node script (AST-free regex on className/style/CSS) rather than a Stylelint/ESLint plugin: fewer deps; upgrade if it produces false positives.
- `muted` and `accent` are Binah token names (grey text, the one action blue), as the spec asks (`text-muted`, `bg-accent`). shadcn used the same names for light hover backgrounds, so in `packages/ui/src/components` its classes were renamed once: `bg-muted` → `bg-mist`, `focus:bg-accent` → `focus:bg-accent-soft`, `text-accent-foreground` → `text-accent-strong`. A component added later with `shadcn add` needs the same rename (comment in `globals.css`). This goes slightly past "theme variables only" of Implementation Context: the alternative left shadcn hovers dark grey or blue.
- Tailwind's default palette is removed (`--color-*: initial` in `tokens.css`): only token colours exist as utilities, so `text-red-500` cannot drift in either. shadcn's `bg-black/10` overlays became `bg-overlay` (the mockup's `rgb(10 14 20 / .42)`), `bg-white` became `bg-surface`.
- `tokens.css` uses `@theme static` so every token is also a CSS variable (`var(--color-accent)`), used by shadcn's variables in `globals.css`.
- No dark theme: the `.dark` variables are gone; `dark:` only applies under a `.dark` ancestor the app never sets.
- Breakpoint `desktop:` = 701 px (tokens.md: ≤ 700 px is mobile). `bs-up` runs 240 ms, not the mockup's 300 ms, to respect the ≤ 240 ms rule of tokens.md.
- Contrast pairs live in a new « Paires de contraste » table of `docs/design/tokens.md`; the check also fails when a hex of tokens.md differs from `tokens.css`.
- `Logo` `size` is the mark height; the wordmark is 0.83× and the gap 0.27× of it (Nav board 36/30/10 px, Logo board 70/56/16 px). `mono` draws mark and wordmark in `currentColor` (accent-strong, paper on dark).
- The Apple icon is the wave mark on white (Logo board « iOS · 180 px »), not the flat favicon the spec names: the board is the visual target. Generated once to `apple-icon.png` with sharp; `icon.svg` is `docs/design/brand/binah-shelf-favicon.svg`.
- `font-heading` (shadcn dialog titles) maps to the serif, as titles are serif in the mockup.
- Review round 1: `lint:tokens` also rejects CSS named colours (after a colour property, or as a Tailwind arbitrary value), colour functions in any case, `font:` shorthands, text and drop shadows; `color-mix()` passes only when it mixes no raw colour (shadcn mixes token variables). In-page links (`href="#add"`) are stripped before the hex test instead of a per-line ignore comment. A token with alpha is refused in a contrast pair. A `shadcn-rename` rule (in `packages/ui/src/components` only) rejects `bg-muted`, `<state>:bg-accent` and `text-accent-foreground`, pointing to `bg-mist` / `bg-accent-soft` / `text-accent-strong`. The condition badge uses `ok` for « Neuf » only.

## Test Plan

- `scripts/check-tokens.test.mjs`: fixtures that must fail (hex in className, inline style, CSS file) and pass (token class, `tokens.css`).
- `packages/ui/src/components/logo.test.tsx`: unique ids, small-size variant, wordmark text.
- `apps/web/__tests__/book-page.test.tsx`: serif class on title.

## Acceptance Traceability

- raw colour fails — `scripts/check-tokens.test.mjs::flags hex in className and style, naming file and line`; also `pnpm run lint:tokens` run by hand on a probe file (outside verify, see Result)
- contrast — `scripts/check-tokens.test.mjs::token pairs meet AA` and `scripts/check-tokens.test.mjs::fails a pair under 4.5:1, naming the pair`
- unique clip ids — `packages/ui/src/components/logo.test.tsx::two logos have distinct clip ids`
- favicon under 24 px — `packages/ui/src/components/logo.test.tsx::uses flat mark below 24px`
- serif + paper — `apps/web/__tests__/book-page.test.tsx::title uses serif token` (classes); computed styles read in Chrome at 1440 and 390 px (outside verify, see Result)

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the branch; no data.

## Review findings

### Round 1 — PASS (adversarial, 0 P1)

- [x] P2 `scripts/check-tokens.mjs:24-33` — named colours and case pass: `text-[red]`, `[color:red]`, `style={{ color: "red" }}`, `bg-[RGB(1,2,3)]`, `color-mix(` — fix: `i` flag, add `color-mix(`, reject CSS colour keywords after `color|background(-color)?|fill|stroke:` and in `-[(color:)?<word>]` (allow `transparent|currentColor|inherit|none`), tests.
- [x] P2 same file — fonts/shadows bypass: `font:` shorthand, `textShadow`/`text-shadow:`, `drop-shadow(` — fix: widen patterns with tests. Default Tailwind shadows (`shadow-md` in popover/select, `shadow-sm` in tabs) and shadow tokens from `binah.css:49-68,344` → follow-up in 01-03 (record there). — Patterns widened with tests; the default Tailwind shadows and the shadow tokens are written in the 01-03 plan (« From 01-02 review »): the tokens belong with the overlay that uses them.
- [x] P2 `check-tokens.mjs:28` — `href="#add"`/`id` anchors flagged as colours — fix: ignore `#` after `href=`/`id=`/`to=` with a test (no blanket ignore comment).
- [x] P2 `check-tokens.mjs:79` — alpha hex treated as opaque in contrast — fix: reject alpha tokens in contrast pairs with a clear message, test.
- [x] P2 `apps/web/app/books/[slug]/page.tsx` — every condition badge is green; `ok` is reserved for positive/Neuf — fix: `bg-ok-soft text-ok` only for `NEW`, otherwise `bg-mist text-ink-2`, test.
- [x] P2 nothing guards the shadcn rename — fix: `lint:tokens` rejects `bg-muted` and `bg-accent` as hover/focus/background classes in `packages/ui/src/components` with a message pointing to `bg-mist`/`bg-accent-soft`, test.
- [~] P2 `globals.css` derived radii (`rounded-lg` 14 px vs button 16 px, `rounded-xl` 19.6 px vs dialog 22 px) — follow-up in 01-03 (record in 01-03 plan Decisions/notes). — Deferred, not fixed here: written in the 01-03 plan, where the dialog, drawer and button radii are built.
- [x] P2 `spec.md` says apple-icon "from the favicon" while the decision uses the wave mark — fix: amend spec line to match the recorded decision.
