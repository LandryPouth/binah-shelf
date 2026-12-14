# RULES.md

The single rulebook for this repository: project constraints, then the operating
rules every agent follows. `CLAUDE.md` imports it, so it is read on every turn — the
workflow itself (intensity, context budgets, stop conditions) lives in `/flow-run`
and `/flow-review`, loaded only when used. Never write a rule in both places.

---

## Project constraints

### Architecture

- Prefer feature-first organization.
- Keep business logic out of UI components, and domain logic testable and
  independent from rendering.
- Isolate data access behind explicit services or repositories when persistence is
  involved.
- Prefer deep modules with clear APIs over many tiny abstractions; introduce no
  speculative abstraction.
- Record a new architectural pattern or a meaningful decision in the active story's
  Decisions section.
- In a larger repo, each epic is one bounded context: integrate with another epic
  through an explicit interface (a function, an API, an event), never its internal
  modules, tables or types.

### Code Quality

- Quality is context efficiency: duplication and complexity make every future story
  more expensive.
- Follow existing conventions before introducing new ones; one implementation per
  business rule.
- Prefer strong typing and explicit boundaries; avoid `any` unless justified in code
  or story notes.
- Keep functions small and intention-revealing.
- Prefer duplication over the wrong abstraction: rule of three, and unify only cases
  that are the same concept and will change together.
- Run deterministic checks (lint, format, duplication) as validation, declared in
  `.coding-flow/config.json` under `validation.quality` so they are executed and
  captured, not asserted. Mutation testing (Stryker/PIT) for STRICT-risk changes is a
  project's explicit opt-in there, never a default.

### Validation

- Validate external inputs at the boundary. Never trust client-side validation
  alone: validate server-side before persistence or privileged actions.
- Keep error handling explicit and user-safe.

### Testing

- New business logic requires tests; TDD for complex logic, permissions,
  validation, transformations, workflows and bug fixes.
- Integration tests where data flow or service boundaries matter; E2E for critical
  user/admin flows. Do not over-test trivial UI.

### Security

- Never expose secrets.
- Never bypass authentication or authorization checks.
- Check permissions server-side.
- A seller or admin page shows only data fetched with the visitor's cookies from `@Roles` API routes, or calls `requireRole` itself: its layout's gate is UX, the page segment still renders.
- Avoid leaking private admin data into public surfaces.
- Treat file uploads, user content, and external inputs as hostile.

These apply at every intensity; only the ceremony around the work scales.

### Binah Shelf — product and design (non-negotiable)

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

---

## Operating rules

### Core Behavior

- The project constraints above come before any agent preference.
- Preserve the current architecture unless the story explicitly changes it.
- Do not bypass tests to make a task pass, and do not change unrelated files.
- Run the relevant validation commands when available.
- Record unresolved risk instead of hiding it.
- Stop and report instead of guessing when the work hits a condition the story
  cannot answer.

### Execution Flow

- Load the smallest context that can finish the work in one pass: the request, the
  active story folder and its acceptance criteria, then targeted searches before any
  broad directory. Read the epic
  `index.md` when sequencing, scope or dependencies are unclear, and project docs
  only when the mode or the risk requires them.
- Implement only the active story's scope. Once scope and edit points are clear,
  deliver code, tests, validation and notes in the same pass.

### Context Boundaries

- `docs/project-context.md` is the current state map — never a scratchpad, log or
  decision journal. Update it only when the project's state, architecture, domains,
  roles, workflows, constraints, risks, roadmap or decision summary change.
- Record a story's tradeoffs and alternatives in its Decisions section, and what
  actually changed — tests run, issues, follow-ups, remaining risks — in its
  `## Result`.

### Tooling Friction

When Coding Flow itself is the obstacle — a gate nothing legitimate can satisfy,
a check that fires on a non-risk or misses a real one, a message that does not
say what to do next — add a row to `docs/DOGFOODING.md` in the same pass.
**Always add one when a check is disabled, relaxed, or exempted to keep going**,
reason included. A failing test, or a gate that rightly demanded one, is the tool
working — that stays out.

### Communication

End with what changed, the validation commands run, and the remaining risks or
follow-ups — concise and grounded in files.
