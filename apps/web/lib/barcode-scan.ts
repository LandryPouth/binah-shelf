import { isbn13Of } from "@binah/shared";

/**
 * « Scanner le code-barres » (story 15-10): the phone's camera reads the barcode on the book's
 * back, and only the ISBN it carries leaves this module, as if typed. Frames stay in the
 * browser: they go from the camera to the `<video>` and to `BarcodeDetector`, never further.
 * No library: a browser without `BarcodeDetector` (`ean_13`) shows no « Scanner » button.
 */

/** A code `BarcodeDetector` read: its format (`ean_13`, `qr_code`…) and its digits. */
export type DetectedBarcode = { format: string; rawValue: string };

type BarcodeDetectorInstance = { detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]> };
type BarcodeDetectorClass = {
  new (options: { formats: string[] }): BarcodeDetectorInstance;
  getSupportedFormats?: () => Promise<string[]>;
};

/** The longest wait between two frames read: at most 10 a second. */
export const SCAN_FRAME_MS = 100;

/**
 * Frames in a row the detector may fail to read before the scan gives up and says the camera is
 * unavailable (about 3 s): a frame not ready yet is skipped, a detector that never reads is not.
 */
export const SCAN_FAILED_FRAMES_MAX = 30;

function detectorClass(): BarcodeDetectorClass | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { BarcodeDetector?: BarcodeDetectorClass }).BarcodeDetector ?? null;
}

/**
 * The ISBN a barcode carries: an EAN-13 of a book (« Bookland », 978 or 979) with a valid check
 * digit. A periodical (977), a price or shop code, an EAN-5 add-on or any other format is null.
 */
export function isbnOfBarcode(code: DetectedBarcode): string | null {
  if (code.format !== "ean_13" || !/^97[89]\d{10}$/.test(code.rawValue)) return null;
  return isbn13Of(code.rawValue) === code.rawValue ? code.rawValue : null;
}

/** Whether this browser can scan: `BarcodeDetector` reading `ean_13`, `getUserMedia`, and a camera. */
export async function canScanBarcodes(): Promise<boolean> {
  const Detector = detectorClass();
  const media = typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
  if (!Detector || typeof media?.getUserMedia !== "function") return false;
  try {
    const formats = (await Detector.getSupportedFormats?.()) ?? [];
    if (!formats.includes("ean_13")) return false;
  } catch {
    return false;
  }
  // The kinds of the devices are known before any permission (their labels are not).
  if (typeof media.enumerateDevices === "function") {
    try {
      const devices = await media.enumerateDevices();
      if (!devices.some((device) => device.kind === "videoinput")) return false;
    } catch {
      // Unknown: the permission's answer decides.
    }
  }
  return true;
}

export type BarcodeScanHandlers = {
  /** A book's ISBN was read: the camera is already stopped. */
  onIsbn: (isbn: string) => void;
  /**
   * Permission refused, no camera, no detector, a detector failing frame after frame, or the
   * camera taken away (its track ended): the camera is already stopped.
   */
  onUnavailable: () => void;
  /** The page was hidden: the camera is already stopped. */
  onHidden?: () => void;
};

/**
 * Opens the rear camera into `video` and reads its frames, at most 10 a second, until a book's
 * ISBN shows. Returns `stop`, which stops every track (also those granted after it was called)
 * and reads no more frames. The camera also stops by itself on a code found, an error, or the
 * page hidden.
 */
export function startBarcodeScan(video: HTMLVideoElement, handlers: BarcodeScanHandlers): () => void {
  let stopped = false;
  let stream: MediaStream | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failedFrames = 0;

  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisibility);
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null;
    video.srcObject = null;
  };
  function onVisibility() {
    if (document.visibilityState !== "hidden" || stopped) return;
    stop();
    handlers.onHidden?.();
  }
  const unavailable = () => {
    if (stopped) return;
    stop();
    handlers.onUnavailable();
  };

  const read = async (detector: BarcodeDetectorInstance) => {
    if (stopped) return;
    try {
      const codes = await detector.detect(video);
      if (stopped) return;
      failedFrames = 0;
      for (const code of codes) {
        const isbn = isbnOfBarcode(code);
        if (isbn) {
          stop();
          handlers.onIsbn(isbn);
          return;
        }
      }
    } catch {
      // A frame not ready yet (the video still starting): the next one is read, up to a limit.
      if (stopped) return;
      failedFrames += 1;
      if (failedFrames >= SCAN_FAILED_FRAMES_MAX) return unavailable();
    }
    if (!stopped) timer = setTimeout(() => void read(detector), SCAN_FRAME_MS);
  };

  document.addEventListener("visibilitychange", onVisibility);
  void (async () => {
    const Detector = detectorClass();
    if (!Detector || typeof navigator.mediaDevices?.getUserMedia !== "function") return unavailable();
    let detector: BarcodeDetectorInstance;
    let granted: MediaStream;
    try {
      detector = new Detector({ formats: ["ean_13"] });
      granted = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    } catch {
      return unavailable();
    }
    // Closed while the permission was asked: the camera granted since is stopped at once.
    if (stopped) {
      for (const track of granted.getTracks()) track.stop();
      return;
    }
    stream = granted;
    // The camera taken away (another app, unplugged): the view would freeze, the seller is told.
    for (const track of granted.getTracks()) track.addEventListener?.("ended", unavailable);
    video.srcObject = granted;
    try {
      await video.play();
    } catch {
      // Autoplay refused: the frames still reach the detector once the video plays.
    }
    void read(detector);
  })();
  return stop;
}
