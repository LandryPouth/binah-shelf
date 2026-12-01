# Story 06-05 — La recherche en direct

## User Value

The reader sees results while typing, without leaving the page: four copies and the matching author under the field on a computer, a search drawer with the field at its top and the results under it on a phone. Enter, the magnifier or « Voir les N résultats » opens the full results. On a phone, the search page also helps before typing: suggestions and recent searches.

## Requirements

Decided by the human on 28/11/2026 (`docs/roadmap.md`, epic 06):

- `GET /v1/search/suggest?q=` (catalog module, public, throttled): for `q` of 2 to 100 characters, the 4 best in-stock copies (as 06-01's items), up to 2 matching authors (name, number of books in stock, number of shops), and the `total` of copies of the full search. Same normalisation and validation as 06-01; small payload (no facets).
- **Desktop** (board Recherche-live): in the bar's search and in the home's hero search, a wide dropdown under the field after 2 characters:
  - « Livres »: 4 rows (cover, title, « author · chez shop », price « FCFA », condition), each opening that copy's page;
  - « Auteur »: the author rows (initials, name, « 9 livres · 5 libraires ») opening `/search?q=<author>`;
  - the foot « Voir les 37 résultats pour « mongo » » with the « Entrée ↵ » hint;
  - keyboard: ↑/↓ move through the rows (`aria-activedescendant`, `role="listbox"` / `option`), Enter opens the active row or, with none active, the full results; Échap closes and keeps the text; a click outside closes;
  - the board's « Recherches proches » is **not** shown: there is no search history to draw it from (no fake data).
- **Mobile** (board Recherche-live-mobile; changed 30/11/2026 by the human): the bar's search icon, the tab bar's « Chercher », the home's hero field, the idle page's floating bar and any other search entry are only triggers, on every page `/search` included; they open the page's one search drawer (the shared Overlay's drawer, nearly full height) with the search field at its top, focused, and the live results right under it, « Voir les N résultats » after them. Before typing the drawer shows what the idle page shows (the chips and « Récentes »). The tab bar is under the drawer. On a phone the cart is in the tab bar only (30/11/2026).
- **Idle search page** `/search` without `q` on mobile (board Recherche-mobile, idle part): « Chercher », the hint « Un titre, un auteur, une matière… ou une simple envie. », the board's three rows of suggestion chips, and « Récentes »: the last 5 searches **of this browser** (local storage, wrapped in try/catch, cleared from the page). The board's « Ce qu'on cherche à Yaoundé » is not shown (no search statistics yet). On desktop, `/search` without `q` shows the same chips and recent searches in the results' place.
- Requests: debounced (200 ms), the previous one aborted when a new key comes, nothing sent under 2 characters; a failed request shows nothing in the dropdown (the full search still works with Enter).
- The home's rule stays: the bar's search waits until the hero's has scrolled under the bar (epic 01).

## Acceptance Criteria

- [x] Given `q=mo`, when `GET /v1/search/suggest` is called, then at most 4 in-stock copies, at most 2 authors and the full search's `total` come back; given `q=m`, then 400 `INVALID_QUERY`.
- [x] Given the bar's search at 1440 px, when « mongo » is typed, then the dropdown of board Recherche-live shows the copies, the author row and « Voir les N résultats pour « mongo » », where N equals the results page's count.
- [x] Given the dropdown open, when ↓ ↓ Enter is pressed, then the second copy's page opens; when Échap is pressed, then the dropdown closes and the text stays; when Enter is pressed with no active row, then `/search?q=mongo` opens.
- [x] Given the home at 1440 px, when the hero search is typed in, then the same dropdown opens under the hero field.
- [x] Given a phone (390 px), when the bar's search icon (or the home's hero field) is tapped, then the search drawer opens with the search field at its top, focused; when « mongo » is typed, then the results show right under the field and « Voir les N résultats » opens the full results; when the drawer is closed (Échap, the backdrop or a swipe), then the focus returns to the trigger. *(Reworded 30/11/2026 after the human's decisions: on a phone the fields are triggers of a search drawer, and the Android emulator check is dropped — proven by tests and a 390 px check in desktop Chrome, plan.md Decisions.)*
- [x] Given `/search` without `q` at 390 px, when rendered, then the chips and the last searches of this browser show, and a chip opens its search; with storage blocked, the page renders without « Récentes ».
- [x] Given fast typing of « mongo beti », when the requests are counted, then no request is sent for « m », at most one is in flight at a time, and only the last answer is drawn.

## Edge Cases

- A very slow network: the dropdown shows the previous answer dimmed until the new one comes, never a spinner over empty space.
- No result for `q`: the dropdown shows « Aucun livre pour « q » » and the « Voir » foot is replaced by a link to clear the field.
- Orientation change on mobile with the keyboard up → the drawer keeps its field at the top, the results under it scroll.
- Screen readers: the number of results is announced (`aria-live="polite"`), once per answer.

## UX

Boards: Recherche-live, Recherche-live-mobile, Recherche-mobile (idle), Main (hero field). The drawer is the shared `Overlay`; the dropdown is a `Popover` from `packages/ui`.

## Out of Scope

- « Recherches proches » and « Ce qu'on cherche à Yaoundé » (they need search statistics; an idea for later).
- Voice search, barcode scan (Phase 2).
