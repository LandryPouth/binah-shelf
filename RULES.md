# RULES.md

What this project asks beyond ordinary good practice. The workflow lives in the
`/flow-*` skills.

- Server-side rules decide: validate external input at the boundary, check permissions
  on the server, never expose a secret or private admin data, treat uploads and user
  content as hostile.
- Business logic stays out of UI components; data access sits behind a service; one
  implementation per business rule; no abstraction before the third real case.
- An epic talks to another through an explicit interface, never its tables or internals.
- New business logic comes with tests. Never weaken a test or a check to get to green.
- Change only what the story needs. Record a real tradeoff in the story's Decisions, and
  what was done, tested and left open in its `## Result`.
- Stop and say so when a decision is missing: a breaking migration, an unclear permission
  model, or an unknown external contract.
- A seller or admin page shows only data fetched with the visitor's cookies from `@Roles` API routes, or calls `requireRole` itself: its layout's gate is UX, the page segment still renders.
- When a Coding Flow check is disabled, relaxed or plainly wrong, add a row to
  `docs/DOGFOODING.md`: this project is its test ground.

## Binah Shelf — product and design (non-negotiable)

Binah Shelf is a multi-vendor marketplace for physical books (new and used) in
Cameroon. The platform holds no stock: each bookshop owns its copies, prices,
photos and stock. Sources of truth, in this order:

1. `docs/product/business-rules.md` — the rules below in full, with their source.
2. `docs/design/README.md` — the mockup is the visual target; each story names
   the exact board(s) it reproduces.
3. `docs/product/dossier-technique.md` — the full functional and technical brief.

Business rules every story must respect:

- One shop per cart and per order; adding a book from another shop asks first.
- The book page lists every in-stock offer of the book, each with its shop, photos,
  condition, description and price (rule P5, owner's decision of 05/12/2026); a
  book card is one book.
- Stock never goes negative, even under concurrency; checkout reserves for 15 min.
- Commission: a configurable rate (10 % at launch) on books only, never on
  delivery; with MMGate's fees it forms one global rate, paid by the reader at
  launch as « Frais de service » (owner, 14/12/2026); the rates are copied onto
  the order and never recomputed.
- Payment is confirmed only by a verified provider callback, never by the client.
- Delivery is confirmed by a 4-digit code the buyer gives at handover; the seller
  never sees it before.
- Money moves only through ledger entries with an origin; no balance is edited.
- Phase 2 (feed, follow a bookshop, clips, events, map, OCR) is not built unless
  the story says so.

Design rules every UI story must respect (details in `docs/design/ui-rules.md`):

- Colours, type, radius and shadows come only from the tokens in `packages/ui`;
  never a raw hex, font or shadow in an app component.
- Minimal first: show what the decision needs; details open on tap.
- One overlay component: a Drawer on mobile (≤ 700 px) is the same Dialog on
  desktop. Mobile never shows a centred modal, confirmations included: an
  AlertOverlay is a bottom drawer on mobile and a centred AlertDialog on desktop,
  never a permanent warning banner.
- No cards, except the bento tiles of the signed-in home.
- Every screen ships both widths: 390 px mobile and 1440 px desktop.
- French copy, from the mockup, through `next-intl` messages.
