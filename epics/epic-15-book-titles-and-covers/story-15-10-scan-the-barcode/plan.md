# Plan — Story 15-10

## Implementation Context

- **Execution mode: `QUICK`.** Web only, no API change, camera frames never leave the browser. The reviewer checks: the tracks stopped on every exit, the feature check, the EAN-13 filter.
- TDD for: the EAN-13 filter and the camera lifecycle (with a mocked `BarcodeDetector` and `getUserMedia`).
- **Branch:** born from `story-15-09-isbn-completes-as-you-type` (or `develop` once 15-09 landed).
- **Targets:** `components/seller/studio/isbn-scanner.tsx`, a hook `useBarcodeScan`, messages fr/en.

## Decisions

- `BarcodeDetector` only, no dependency (owner 14/12: scan as a separate story after 15-09).
- **Where the code lives:** `apps/web/lib/barcode-scan.ts` holds the rules without React (`isbnOfBarcode`, `canScanBarcodes`, `startBarcodeScan`, which returns `stop`); `components/seller/studio/isbn-scanner.tsx` is the button and the overlay. The plan's `useBarcodeScan` hook became a plain `startBarcodeScan` called by one effect: testable with fake timers, no hook to mock.
- **The one overlay:** the spec's « full-screen sheet (`Sheet`/`Dialog`) » is the project's `Overlay` (RULES: one overlay component, a bottom drawer at 390 px, a dialog at 1440 px). The video fills the drawer's width at 390 px (3:4), 16:9 in the desktop dialog.
- **The camera follows the open state, not the video's mount:** the drawer's exit animation keeps its content mounted for a moment (and forever in jsdom); tying the camera to the element would leave it on during the animation. An effect on `[open, video]` stops every track the moment the overlay closes.
- **A camera granted after the close is stopped at once** (the permission prompt answered after « Annuler »).
- **Frames:** one `detect` at a time, the next 100 ms after the previous answer: at most 10 a second, never two in flight on a slow phone.
- **« Scanner » only while the ISBN is editable.** Assumption (owner absent): a sheet filled and locked from another ISBN shows no « Scanner »; « Changer l'ISBN » (15-07) asks, clears, and then « Scanner » shows. This is how the spec's « goes through « Changer d'ISBN » first » is met, without a second confirmation path. An unlocked sheet whose typed title is another book's: the scanned ISBN is « as if typed », so 15-07's MISMATCH answer applies (nothing overwritten).
- **Page hidden:** the camera stops and the overlay closes (no message): coming back, the seller taps « Scanner » again.
- **No camera known before the permission:** `enumerateDevices` gives the kinds without a permission; no `videoinput` hides the button. When it cannot answer, the permission decides (refused = the message).
- **The message** « Caméra indisponible : tapez l'ISBN. » is an `<output>` under the field's hint (a status, read by screen readers), gone at the next keystroke; the focus goes to the field after the overlay gives it back to « Scanner ».

## Review findings

### Round 1 — PASS (fresh reviewer, QUICK) — 0 P1, 4 P3

- [x] P3 apps/web/components/seller/book-fields.tsx:320 — focus return after « Caméra indisponible » depends on a setTimeout racing React's commit and `useReturnFocus` (focus may land on « Scanner ») — fix: focus the ISBN field from an effect keyed on `scanUnavailable` once `open` is false, or give `Overlay` a return-focus target. — done: `IsbnScanner` takes `fieldId` and focuses the field from an effect after the overlay's return of focus (child effects run first), no timer; existing criterion 4 test.
- [x] P3 apps/web/components/seller/studio/isbn-scanner.tsx (onIsbn) + book-fields.tsx:315 — after a successful scan answered CATALOGUE, « Scanner » unmounts and focus falls to body — fix: on `onIsbn`, focus the ISBN field the same way. — done: same effect on a code found; test « a code found gives the ISBN field the focus… ».
- [x] P3 apps/web/lib/barcode-scan.ts (read loop catch) — `detect` throwing on every frame, or the track ending (`ended`), loops forever on a frozen view with no message — fix: after N consecutive errors or on `track.onended`, call `unavailable()`; test it. — done: `SCAN_FAILED_FRAMES_MAX` (30 in a row, ~3 s) and the tracks' `ended` call `unavailable()`; three tests in barcode-scan.test.ts.
- [x] P3 apps/web/__tests__/listing-studio.test.tsx — no test unmounts the scanner/studio while the overlay is open — fix: add a test that the camera is stopped on unmount. — done: test « the studio unmounted with the scanner open stops the camera ».
