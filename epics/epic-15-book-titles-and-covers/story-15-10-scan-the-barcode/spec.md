# Story 15-10 — Scanner le code-barres

## User Value

A seller at the stall holds the book's back to their phone: the camera reads the barcode, the ISBN fills itself, and 15-07's lookup fills the sheet. No typing, no typo. On a device or browser that cannot scan, nothing changes: they type the ISBN, with 15-09's suggestions. *(owner, 14/12/2026)*

## What exists today (repo-observed)

- Story 15-07: the ISBN is the first field of the studio's step 1; a complete valid ISBN runs `GET /v1/seller/editions/by-isbn`.
- Story 15-09: suggestions while typing.
- No camera use anywhere in the web app.

## Requirements

- A « Scanner » button beside the ISBN field, shown only when the browser has the `BarcodeDetector` API with the `ean_13` format (Chrome on Android, most sellers) and a camera (`navigator.mediaDevices.getUserMedia`). Elsewhere, no button.
- Tapping it opens a full-screen sheet (shadcn `Sheet`/`Dialog` from `packages/ui`): the rear camera's live view (`facingMode: environment`), a frame to aim at the barcode, « Annuler ».
- Detection on video frames (at most 10 a second). The first `ean_13` code starting with `978` or `979` with a valid check digit closes the sheet, sets the field and runs 15-07's lookup (a sheet already filled from another ISBN goes through 15-07's « Changer d'ISBN » first). Other barcodes (prices, `977` periodicals) are ignored.
- The camera is stopped (every track) on close, on « Annuler », on a found code, and when the page is hidden.
- Permission refused or no camera: the sheet closes with « Caméra indisponible : tapez l'ISBN. » and the focus goes back to the field.
- Nothing is recorded or sent: frames stay in the browser; only the ISBN goes to the API, as if typed.
- No new dependency unless `BarcodeDetector` is missing on a target the owner names (then a later story).

## Acceptance Criteria

1. The button exists only with `BarcodeDetector` (`ean_13`) and a camera.
2. A valid 978/979 EAN-13 fills the field and runs the lookup; other codes are ignored.
3. The camera stops on every way out (close, cancel, found, page hidden).
4. Refused permission or no camera: the message, focus back on the field, nothing blocked.
5. No frame or image leaves the browser.
6. Browser check: emulator (`cdt android`) or the desktop with a mocked detector, recorded in `## Result`.

## Out of Scope

- A barcode library for browsers without `BarcodeDetector`.
- Scanning anything but the ISBN.
