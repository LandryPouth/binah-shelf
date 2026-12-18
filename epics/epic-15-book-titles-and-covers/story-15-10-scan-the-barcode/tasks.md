# Tasks — Story 15-10

## Status: done

## Implementation

- [x] EAN-13 filter and the camera's lifecycle (red tests first): `apps/web/lib/barcode-scan.ts`, `apps/web/__tests__/barcode-scan.test.ts`
- [x] `IsbnScanner` overlay, button behind the feature check, messages fr/en: `components/seller/studio/isbn-scanner.tsx`, `components/seller/book-fields.tsx` (`onScanIsbn`), `components/seller/studio/listing-studio.tsx`, `messages/{fr,en}.json` (`isbnFirst.scan`)

## Validation

- [ ] Commands green, through `heavy ai-flow verify --story`

## Acceptance Traceability

1. apps/web/__tests__/barcode-scan.test.ts::canScanBarcodes — criterion 1 (detector, ean_13, getUserMedia, a video input) ; apps/web/__tests__/listing-studio.test.tsx::criterion 1: no « Scanner » without BarcodeDetector (ean_13) and a camera
2. apps/web/__tests__/barcode-scan.test.ts::isbnOfBarcode — criterion 2 ; apps/web/__tests__/listing-studio.test.tsx::criteria 2 and 3: the rear camera opens; other codes are skipped; the book's EAN-13 fills the field, runs the lookup and stops the camera
3. apps/web/__tests__/barcode-scan.test.ts::startBarcodeScan (found, stop, granted after the stop, page hidden) ; apps/web/__tests__/listing-studio.test.tsx::criterion 3: « Annuler » stops the camera / Escape (any close) stops the camera too
4. apps/web/__tests__/barcode-scan.test.ts::a refused permission or no camera says it is unavailable ; apps/web/__tests__/listing-studio.test.tsx::criterion 4: a refused permission closes the sheet, says « Caméra indisponible : tapez l'ISBN. », and gives the field the focus
5. apps/web/__tests__/barcode-scan.test.ts::criterion 5: no frame leaves the browser (no request during a scan; no send or frame-copy API in the scanner's code) ; apps/web/__tests__/listing-studio.test.tsx::criterion 5: only the ISBN reaches the API, as if typed
6. Browser check (cdt, desktop Chromium with a mocked `BarcodeDetector` and a canvas camera), outside the suite: recorded in `## Result`.

## Result

### Implementation (18/12, start f71825de)

- Web only, no API or schema change, no new dependency, no environment variable.
- Targeted runs: `pnpm exec vitest run __tests__/barcode-scan.test.ts __tests__/listing-studio.test.tsx` 89/89; `__tests__/messages-parity.test.ts`, `no-hardcoded-text`, `messages-icu`, `overlays`, `missing-message` 29/29; `heavy pnpm exec tsc --noEmit -p apps/web` clean; `scripts/check-native-elements.mjs`, `check-tokens.mjs`, `check-messages.mjs`, `check-project-name.mjs` exit 0; oxlint on the touched files: no new warning (the 2 lock-icon `role="img"` ones are older).

### Browser check (18/12, criterion 6)

`binah-heavy binah-serve` (development database, the demo seller « Kiosque Ngoa-Ekellé », no account created), the agents' Chromium through cdt. Desktop Chromium on Linux has no `BarcodeDetector` and no camera: an init script gave the page a fake `BarcodeDetector` (`ean_13`; empty frames, then a `977` periodical for 3 frames, then `9782708701236`) and a fake rear camera (`getUserMedia` answering a canvas `captureStream`, its tracks counting their `stop`). A real phone was not used.

- **fr, 390 px:** « Scanner » (barcode icon) beside « Pas d'ISBN ? »; the bottom drawer « Scanner le code-barres » with the live view, the white frame, « Annuler » full width. The `977` frames were skipped; frame 18 filled the ISBN field with 9782708701236, the drawer closed, the track stopped (`stopped: 1`), `srcObject` emptied, and `GET /api/v1/seller/editions/by-isbn?isbn=9782708701236` ran (the development database answered « Recherche impossible pour l'instant », 15-07's UNKNOWN). `getUserMedia` got `{ video: { facingMode: { ideal: "environment" } }, audio: false }`.
- **« Annuler »:** the track stopped and the frame reads stopped (24 before, 24 two seconds after).
- **Permission refused:** the drawer closed at once, « Caméra indisponible : tapez l'ISBN. » in red under the hint, the focus in the ISBN field.
- **fr, 1440 px:** the centred dialog (16:9 view, « Annuler » right); scan found, track stopped.
- **en, 1440 and 390 px:** « Scan », « Scan the barcode », « Hold the barcode on the back of the book inside the frame. », « Cancel »; scan found, track stopped.
- **No detector (the real Chromium, no init script):** no « Scanner »; « Pas d'ISBN ? » / « No ISBN? » alone.
- Requests during the scans: only the studio's own (`by-isbn`, `cover?isbn=`, the draft's `PATCH`); none carried an image. No console error. Servers stopped, tab closed; screenshots kept out of the repository.
- Not covered in the browser: the page hidden (covered by `barcode-scan.test.ts`); a real Android phone (see Human to-do).

### Review and closure (18/12)

- Review round 1 (fresh reviewer, QUICK): PASS, 0 P1, 4 P3, all fixed in 705c4cae: focus to the ISBN field after a code found or « Caméra indisponible » from an effect (no timer); a detector failing 30 frames in a row or a camera track ending stops the scan with the unavailable message; a test for unmount with the scanner open. Targeted tests 94/94 (`barcode-scan.test.ts`, `listing-studio.test.tsx`), web `tsc --noEmit` clean, oxlint no new warning.
- Closing verify (`binah-heavy ai-flow verify --story`): green, 4 commands (typecheck, test, lint, lint:deps), `.coding-flow/runs/2026-12-18T13-25-48-625Z-verify.json`.

### Rollback Notes

- Revert the story's commits: web only, no migration, no API, no dependency, no environment variable.

## Human to-do

- [ ] (later) Try « Scanner » once on a real Android phone (Chrome) on a book's back, before telling the shops about it: the check above used a mocked detector and camera.
