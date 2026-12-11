# Story 01-07 — La barre de défilement au bord, jamais dans la marge

Asked by the owner on 11/12/2026, from a screenshot of the sign-in dialog: a grey scrollbar shows inside the dialog, inset in its padding. Rule: no native scrollbar anywhere in the app; every scroll container is a `ScrollArea` (`packages/ui/src/components/scroll-area.tsx`, shadcn/Radix), and its bar sits flush on the component's outer edge, not inside its padding: the padding belongs to the content inside the viewport, not to the scroll root.

## Status: done

## Context

- `packages/ui/src/components/overlay.tsx`: the one Dialog (desktop) / Drawer (mobile) of the app. Its body is already a `ScrollArea`, but the dialog carries `px-10` (`px-6` in the drawer) and the body only bleeds 8 px into it (`-mx-2 px-2`), so the thumb is drawn 32 px (16 px) inside the edge: the bar the owner saw.
- `packages/ui/src/components/select.tsx`: the one native `overflow-y-auto` left, on the Select's content.
- Other `ScrollArea`s (search drawer, filter drawer, rails, chips, table) already put their padding inside the viewport.
- Execution mode: `QUICK`.
- Avoid: a second scroll component, a CSS hack on `::-webkit-scrollbar`, changing the overlay's look (same gutters, same title, same footer).

## Acceptance Criteria

- [x] Given the sign-in dialog (`?modal=login`) and every `Overlay` (centred dialog, side panel, bottom drawer) whose content is taller than the screen, when it opens at a short viewport (390×600, 1440×600), then its body scrolls through `ScrollArea`, the thumb is flush with the overlay's right edge (no padding between the bar and the edge), no native scrollbar shows, and the title, body and footer keep their gutters.
- [x] Given `apps/web` and `packages/ui`, when the source is scanned, then no `overflow-auto`, `overflow-y-auto`, `overflow-x-auto`, `overflow-scroll`, `overflow-y-scroll` or `overflow-x-scroll` class (nor an inline `overflow: auto|scroll`) sits on a visible scroll container outside `ScrollArea` itself. Exceptions, listed in the guard: none left (the Select's content clips, its Radix viewport scrolls with the native bar hidden and the scroll-up/down buttons).
- [x] Given the guard tests, when someone adds a native overflow scroll class to `apps/web` or `packages/ui`, then a source-scan test fails naming the file; and a render test proves the overlay's content sits inside `[data-slot=scroll-area-viewport]`, the scroll root carries no horizontal padding and the overlay's panel carries none either (padding on the header, the viewport and the footer).

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | bar on the overlay's edge | `packages/ui/src/components/overlay.test.tsx::the body's ScrollArea spans the panel edge to edge`; `apps/web/__tests__/auth-modal.test.tsx::its form scrolls in a ScrollArea whose bar sits on the dialog's edge`; `cdt` (thumb position, see Result) |
| 2 | no native scroll in the source | `scripts/check-native-elements.test.mjs::a stylesheet fails on overflow auto or scroll, not on hidden, clip or a comment` |
| 3 | guard tests | `scripts/check-native-elements.test.mjs::a native scroll fails in the shadcn primitives too, but not in ScrollArea itself`; `packages/ui/src/components/overlay.test.tsx::the body's ScrollArea spans the panel edge to edge` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Result

- `packages/ui/src/components/overlay.tsx`: the panel (Dialog `px-10`, Drawer `px-6`) loses its horizontal padding (`px-0`); the gutter moves to the head, the body's ScrollArea viewport and the footer. The body's ScrollArea now spans the panel edge to edge, so the thumb is drawn on the panel's right edge. Every `Overlay` benefits (sign-in/sign-up, book sheets, offers, account, seller, admin, storefront, onboarding, the `/design` gallery).
- `packages/ui/src/components/select.tsx`: the Select's content clips (`overflow-hidden`) instead of `overflow-y-auto`; its Radix viewport scrolls with the native bar hidden and the scroll-up/down buttons.
- `scripts/check-native-elements.mjs` (`pnpm run lint`): the native scroll rule now also runs on the shadcn primitives (all but `scroll-area.tsx`, the one native scroll, its bar hidden by Radix) and on the stylesheets of `apps/web` and `packages/ui` (`overflow(-x|-y): auto|scroll`). It would have caught the old Select. No exception is left.
- Tests: `scripts/check-native-elements.test.mjs` (+2: primitives, stylesheets), `overlay.test.tsx` (+3: centre, side, drawer: body root and panel carry no horizontal padding, the content sits in `[data-slot=scroll-area-viewport]`, the gutter on viewport, head and footer), `auth-modal.test.tsx` (+2: the sign-in form in the viewport at 1440 and 390 px).
- Checked in Chrome on 11/12/2026, signed out (isolated context), `/?modal=login`: at 1440×600 the dialog (460→980 px) scrolls, its thumb at 974→980 px, flush on the edge; at 390×600 (mobile) the drawer (0→390) scrolls, its thumb at 384→390. No element with a native scrollbar on the page in either case. Gutters unchanged (40 px / 24 px).
- Review round 1 fixes: the guard now reads a stylesheet as a whole (a declaration split over lines), any case, one or two values (`overflow: hidden auto`), the logical axes (`overflow-block`/`-inline`) and every `@apply` list; the inline-style check takes the same values and `overflowBlock`/`overflowInline`. Two tests in `check-native-elements.test.mjs` (red on the previous guard, green now); the repository stays clean under the wider guard. `select.test.tsx` (new, 2 cases: item-aligned and popper): a 40-item list clips its content (`overflow-hidden`, no native overflow class), scrolls in the Radix viewport whose native bar Radix hides, and renders the scroll-up and scroll-down buttons. The overlay and sign-in padding checks now also catch `p-*` and breakpoint variants (`sm:px-6`); the Dialog's base `p-4` is allowed because `px-0` overrides its sides.
- Long Select in Chrome: no target today. The app's only Select (book language, `apps/web/components/seller/book-fields.tsx`) has 3 items, so no page shows a list long enough to scroll at 600 px. The clipping and Radix scroll viewport/buttons are proven by `packages/ui/src/components/select.test.tsx` (item-aligned and popper); the first story that adds a long Select checks it in Chrome.
- Not in scope: the document's own scrollbar (the page itself), which the owner's screenshot did not concern.

## Review findings

### Round 1 — PASS (tests / spec) — 0 P1

- [x] P2 `scripts/check-native-elements.mjs:47` (`CSS_SCROLL`) and `:359` (inline style) — the guard misses `@apply overflow-y-auto`, two-value `overflow: hidden auto` (CSS and inline), uppercase `AUTO`, a declaration split over two lines, `overflow-block`/`overflow-inline` — fix: pass every `@apply` line through `SCROLL_CLASS`, case-insensitive CSS regex accepting two values and the logical properties, same for the inline two-word value; a test per case in `check-native-elements.test.mjs`.
- [x] P3 `packages/ui/src/components/select.tsx:71` — a long Select still scrolling (wheel and up/down buttons, `popper` mode) is unproven — fix: a test that the content clips and the Radix viewport/scroll buttons are rendered for a long list, plus a `cdt` check at 600 px height noted in Result.
- [x] P3 `overlay.test.tsx` / `auth-modal.test.tsx` — the horizontal-padding regex `^-?(px|pl|pr|mx|ml|mr)-` ignores `p-*` and variants (`sm:px-6`) — fix: widen to `(^|:)-?(p|px|pl|pr|mx|ml|mr)-` and keep the expectation consistent (tailwind-merge output).
