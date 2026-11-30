# Story 06-04 — L'accueil public

## User Value

A visitor lands on Binah Shelf, understands in one screen what it is (« Tous les livres du pays, sur une seule étagère »), searches straight from the hero, and sees real copies just put on the shelves and the real bookshops that sell them.

## Requirements

- `/` signed out (and signed in until epic 11 builds the connected home), from boards Main (desktop) and Accueil-mobile, top to bottom:
  1. **Hero**: the eyebrow « Livres neufs & d'occasion · Yaoundé et Douala », the title, the sentence, the hero search field (`data-hero-search`, submits `q` to `/search`; the bar's search waits until it has scrolled under the bar, as built in epic 01), the suggestion chips of the board (« Programme de 3e », « Littérature camerounaise », « Développement personnel », « BD & mangas », « En anglais »), each a link to `/search` with its query or filter (a rayon or `language=en` once 06-02 has landed; until then a plain `q`).
  2. **The hero shelf**: up to 6 real books in stock as spines on a shelf. Hover or focus brings one out with its title and « Voir le livre → » to its default copy; « Passez sur l'étagère : chaque livre sort du rayon. » Keyboard reachable; reduced motion: no animation. Fewer than 3 books in stock → the shelf is not drawn and the hero keeps its height.
  3. **« Arrivés cette semaine »**: a `Rail` of the most recently published in-stock copies (one per book, newest first, at most 12), each the listing card of 06-01 naming its shop; « Tout le catalogue → » links to `/search` with no filter set to « newest » once 06-02 has landed. Fewer than 4 copies this week → the rail takes the most recent ones regardless of the week and the title becomes « Derniers arrivés ». No copy at all → the section is replaced by the empty state inviting bookshops (« Ouvrir ma boutique »).
  4. **« Le principe »**: the board's explanation (« Vous voyez l'exemplaire, pas seulement le titre. ») with a real in-stock used copy as the example (its condition, shop, price, « Voir ce livre »). The « Les photos » line appears only when the copy has photos (epic 04). No used copy in stock → the explanation alone, at the same height.
  5. **« Comment ça marche »**: the three steps of the board, static copy.
  6. **« Les libraires »**: real shops with at least one copy in stock (initials, name, district · city, number of books in stock), at most 6, « Toutes les boutiques → » to `/stores`. The « Suivre » button is not shown (Phase 2). No shop yet → the section is left out.
  7. **Phase 2 teaser**: the board's block « Bientôt : les libraires en vidéo, les sorties, la carte. », static, marked « Phase 2 ».
  8. **Seller block**: « Ouvrez votre boutique en une après-midi. », its three lines and « Ouvrir ma boutique » → `/sell`.
  9. The footer of epic 01, unchanged.
- One API call for the home's data: `GET /v1/home` (catalog module, public, cached for 60 s): `shelf` (books), `arrivals` (copies + whether they are from this week), `example` (a used copy or null), `stores` (shops with in-stock counts). No user data.
- Everything renders server-side; the page is usable without JavaScript apart from the shelf's animation.

Assumption (unconfirmed): the seller block's commission line follows rule A1 (decided on 27/11/2026): « 10 % de commission, seulement sur les livres remis. » The board says « 5 % de commission pendant le pilote », from the brief's pilot rate (§3.1), which rule A1 replaced. Question to the human: 10 %, or keep a pilot rate of 5 % (then rule A1 changes first)?

## Acceptance Criteria

- [x] Given the seed, when `/` renders at 1440 px and 390 px, then its sections follow boards Main and Accueil-mobile in order, with real copies and shops from the API and no figure, name or price written in a component.
- [x] Given the hero search, when « oyono » is submitted, then `/search?q=oyono` opens; given a chip, then its search opens.
- [x] Given the page scrolled until the hero search is under the bar, when the bar is looked at, then its search field appears; above, it stays hidden (epic 01 behaviour kept).
- [x] Given 2 copies published this week and 10 older ones, when the home renders, then the rail's eyebrow reads « Derniers arrivés » (its title stays « Fraîchement posés sur les étagères ») and it shows the most recent copies; given 5 this week, the eyebrow is « Arrivés cette semaine » with those 5.
- [x] Given a catalogue with no copy in stock, when the home renders, then the arrivals section is the bookshop invitation, the shelf and « Les libraires » are left out, and no section is an empty box.
- [x] Given the hero shelf, when a spine is focused with the keyboard, then it comes out with its title and « Voir le livre → », which opens that book's default copy; with `prefers-reduced-motion`, nothing moves.
- [x] Given `GET /v1/home`, when called, then it answers without a session, its stores have `inStock ≥ 1`, and its arrivals are in stock and one per book.

## Edge Cases

- A shop whose copies all sold out since the cache → may appear for up to 60 s; its count is never negative.
- Very long titles on spines → truncated with an ellipsis, full title on focus.
- The API down → the static sections (hero, principle text, steps, Phase 2, seller block) still render, the data sections show the error state in their place.

## UX

Boards: Main, Accueil-mobile, Etats (empty and error states). Rail, BookCover and the listing card are reused; the shelf is a new component in `apps/web/components/home/`.

## Out of Scope

- The connected home (bento, suggestions, « en route », requests: epic 11).
- « Suivre » a bookshop, clips, events, map (Phase 2).
- Live results under the hero search (06-05).
