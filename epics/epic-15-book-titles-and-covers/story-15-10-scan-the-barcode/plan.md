# Plan — Story 15-10

## Implementation Context

- **Execution mode: `QUICK`.** Web only, no API change, camera frames never leave the browser. The reviewer checks: the tracks stopped on every exit, the feature check, the EAN-13 filter.
- TDD for: the EAN-13 filter and the camera lifecycle (with a mocked `BarcodeDetector` and `getUserMedia`).
- **Branch:** born from `story-15-09-isbn-completes-as-you-type` (or `develop` once 15-09 landed).
- **Targets:** `components/seller/studio/isbn-scanner.tsx`, a hook `useBarcodeScan`, messages fr/en.

## Decisions

- `BarcodeDetector` only, no dependency (owner 14/12: scan as a separate story after 15-09).

## Review findings

