# Story 01-02 — Tokens, polices et logo

## User Value

Every screen built after this story looks like Binah Shelf by default — white, blue,
grey, Instrument Serif titles — and an agent cannot drift: a raw colour in an app
component fails the build.

## Requirements

- `packages/ui/src/styles/tokens.css`: every token of `docs/design/tokens.md`, exposed to Tailwind 4 (`@theme`) under the role names (`bg-paper`, `text-ink`, `text-muted`, `bg-accent`, `border-line`…), plus radius and the three animations with `prefers-reduced-motion`.
- shadcn theme variables (`--primary`, `--background`, `--ring`…) mapped onto these tokens, so stock shadcn components already look right.
- Fonts via `next/font/google`: Instrument Serif (400, italic), Geist, Geist Mono, as `--font-serif`, `--font-sans`, `--font-mono`.
- `<Logo>` in `packages/ui`: mark (three books, left one tilted, blue waves, red dot) + wordmark "Bi" ink / "Shlf" accent-strong; props `size`, `variant: full|mark|mono`, `onDark`; built from `docs/design/brand/*.svg` with unique clip ids per instance. Below 24 px it uses the flat favicon mark.
- `apps/web/app/icon.svg` from the favicon and `apple-icon` from the wave mark on white (Logo board « iOS · 180 px »); `<title>` "Binah Shelf".
- `/books/[slug]` from 01-01 restyled with tokens only (title in serif, price, muted meta).
- Drift check `pnpm run lint:tokens` (in `lint`): fails on a hex/rgb/hsl colour, `font-family` or `box-shadow` literal in `apps/web/**` and in `packages/ui/src/components/**` outside `tokens.css`; and checks AA contrast of the text/background token pairs listed in `tokens.md`.

## Acceptance Criteria

- [x] Given a component in `apps/web` with `className="text-[#123456]"` or `style={{color:'#123456'}}`, when `pnpm run lint:tokens` runs, then it fails naming file and line.
- [x] Given the token pairs ink/paper, muted/paper, surface/accent, when the contrast check runs, then each is ≥ 4.5:1 or the check fails naming the pair.
- [x] Given `<Logo size={38}/>` rendered twice on one page, when the DOM is inspected, then the two clipPath ids differ and both marks render.
- [x] Given `<Logo size={16}/>`, when rendered, then the flat favicon mark is used.
- [x] Given `/books/les-impatientes`, when computed styles are read, then the title uses Instrument Serif and the page background is `#F7F8FA`.

## Edge Cases

- Dark backgrounds: `onDark` switches the wordmark to paper / `#8DBAE3` as in `Logo` board.
- "BiShlf" appears only inside the logo; any visible text says "Binah Shelf".

## UX

Boards: `Logo`, `Identite` (`docs/design/maquette/`), online page « 7 · Identité, logo & composants ».

## Out of Scope

Components beyond Logo (01-03), navigation (01-04).
