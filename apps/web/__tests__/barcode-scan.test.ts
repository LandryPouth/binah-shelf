// Story 15-10 — « Scanner le code-barres »: the EAN-13 filter, the feature check and the camera's lifecycle.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canScanBarcodes, isbnOfBarcode, SCAN_FAILED_FRAMES_MAX, startBarcodeScan } from "@/lib/barcode-scan";

type Code = { format: string; rawValue: string };

/** A camera whose tracks say when they are stopped. */
function fakeCamera() {
  const tracks = [{ stop: vi.fn() }, { stop: vi.fn() }];
  const stream = { getTracks: () => tracks } as unknown as MediaStream;
  return { stream, tracks, stopped: () => tracks.every((track) => track.stop.mock.calls.length > 0) };
}

/** A BarcodeDetector answering, frame after frame, the codes given (then nothing). */
function installDetector(frames: Code[][], formats = ["ean_13", "qr_code"]) {
  const detect = vi.fn(async () => frames.shift() ?? []);
  const Detector = vi.fn(function (this: { detect: typeof detect }) {
    this.detect = detect;
  }) as unknown as { getSupportedFormats: () => Promise<string[]> };
  Detector.getSupportedFormats = async () => formats;
  vi.stubGlobal("BarcodeDetector", Detector);
  return { detect, Detector };
}

function installCamera(answer: () => Promise<MediaStream>, devices: { kind: string }[] = [{ kind: "videoinput" }]) {
  const getUserMedia = vi.fn(answer);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia, enumerateDevices: async () => devices },
  });
  return getUserMedia;
}

function video() {
  const element = document.createElement("video");
  element.play = vi.fn(async () => undefined);
  return element;
}

const flush = async () => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, "mediaDevices");
});

describe("isbnOfBarcode — criterion 2: only a book's EAN-13", () => {
  it("takes an EAN-13 of 978 or 979 with a valid check digit", () => {
    expect(isbnOfBarcode({ format: "ean_13", rawValue: "9782070612758" })).toBe("9782070612758");
    expect(isbnOfBarcode({ format: "ean_13", rawValue: "9791032710630" })).toBe("9791032710630");
  });

  it("ignores a wrong check digit, a periodical (977), a price code, another format", () => {
    expect(isbnOfBarcode({ format: "ean_13", rawValue: "9782070612759" })).toBeNull();
    expect(isbnOfBarcode({ format: "ean_13", rawValue: "9771234567003" })).toBeNull();
    expect(isbnOfBarcode({ format: "ean_13", rawValue: "3017620422003" })).toBeNull();
    expect(isbnOfBarcode({ format: "ean_5", rawValue: "51299" })).toBeNull();
    expect(isbnOfBarcode({ format: "qr_code", rawValue: "9782070612758" })).toBeNull();
    expect(isbnOfBarcode({ format: "code_128", rawValue: "9782070612758" })).toBeNull();
  });

  it("ignores the placeholder of zeros and anything but 13 digits", () => {
    expect(isbnOfBarcode({ format: "ean_13", rawValue: "9780000000002" })).toBeNull();
    expect(isbnOfBarcode({ format: "ean_13", rawValue: "978207061275" })).toBeNull();
    expect(isbnOfBarcode({ format: "ean_13", rawValue: "978-2070612758" })).toBeNull();
  });
});

describe("canScanBarcodes — criterion 1: BarcodeDetector with ean_13 and a camera", () => {
  it("is true with the detector, ean_13 and a video input", async () => {
    installDetector([]);
    installCamera(async () => fakeCamera().stream);
    expect(await canScanBarcodes()).toBe(true);
  });

  it("is false without BarcodeDetector", async () => {
    installCamera(async () => fakeCamera().stream);
    expect(await canScanBarcodes()).toBe(false);
  });

  it("is false when the detector does not read ean_13", async () => {
    installDetector([], ["qr_code"]);
    installCamera(async () => fakeCamera().stream);
    expect(await canScanBarcodes()).toBe(false);
  });

  it("is false without getUserMedia, or without any camera", async () => {
    installDetector([]);
    expect(await canScanBarcodes()).toBe(false);
    installCamera(async () => fakeCamera().stream, [{ kind: "audioinput" }]);
    expect(await canScanBarcodes()).toBe(false);
  });

  it("is false when the detector's formats cannot be read", async () => {
    const { Detector } = installDetector([]);
    Detector.getSupportedFormats = async () => {
      throw new Error("no");
    };
    installCamera(async () => fakeCamera().stream);
    expect(await canScanBarcodes()).toBe(false);
  });
});

describe("startBarcodeScan — criteria 2, 3 and 4", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("asks the rear camera, skips other codes, gives the first book's ISBN and stops the camera", async () => {
    const camera = fakeCamera();
    const getUserMedia = installCamera(async () => camera.stream);
    const { detect } = installDetector([
      [{ format: "ean_13", rawValue: "9771234567003" }],
      [{ format: "ean_5", rawValue: "51299" }, { format: "ean_13", rawValue: "9782070612759" }],
      [{ format: "ean_13", rawValue: "3017620422003" }, { format: "ean_13", rawValue: "9782070612758" }],
    ]);
    const onIsbn = vi.fn();
    const element = video();
    startBarcodeScan(element, { onIsbn, onUnavailable: vi.fn() });
    await flush();
    expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: { ideal: "environment" } }, audio: false });
    expect(element.srcObject).toBe(camera.stream);
    expect(onIsbn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(onIsbn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(onIsbn).toHaveBeenCalledExactlyOnceWith("9782070612758");
    expect(camera.stopped()).toBe(true);
    expect(element.srcObject).toBeNull();
    await vi.advanceTimersByTimeAsync(1000);
    expect(detect).toHaveBeenCalledTimes(3);
  });

  it("reads at most 10 frames a second", async () => {
    installCamera(async () => fakeCamera().stream);
    const { detect } = installDetector([]);
    startBarcodeScan(video(), { onIsbn: vi.fn(), onUnavailable: vi.fn() });
    await flush();
    await vi.advanceTimersByTimeAsync(1000);
    expect(detect.mock.calls.length).toBeLessThanOrEqual(11);
    expect(detect.mock.calls.length).toBeGreaterThanOrEqual(9);
  });

  it("stops every track on stop (close, « Annuler »), and reads no more frames", async () => {
    const camera = fakeCamera();
    installCamera(async () => camera.stream);
    const { detect } = installDetector([]);
    const element = video();
    const stop = startBarcodeScan(element, { onIsbn: vi.fn(), onUnavailable: vi.fn() });
    await flush();
    stop();
    expect(camera.stopped()).toBe(true);
    expect(element.srcObject).toBeNull();
    const calls = detect.mock.calls.length;
    await vi.advanceTimersByTimeAsync(1000);
    expect(detect.mock.calls.length).toBe(calls);
  });

  it("stops a camera granted after the stop (closed while the permission was asked)", async () => {
    const camera = fakeCamera();
    let grant: (stream: MediaStream) => void = () => undefined;
    installCamera(() => new Promise((resolve) => (grant = resolve)));
    const { detect } = installDetector([]);
    const element = video();
    const stop = startBarcodeScan(element, { onIsbn: vi.fn(), onUnavailable: vi.fn() });
    await flush();
    stop();
    grant(camera.stream);
    await flush();
    expect(camera.stopped()).toBe(true);
    expect(element.srcObject).toBeNull();
    await vi.advanceTimersByTimeAsync(1000);
    expect(detect).not.toHaveBeenCalled();
  });

  it("stops the camera when the page is hidden, and says so", async () => {
    const camera = fakeCamera();
    installCamera(async () => camera.stream);
    installDetector([]);
    const onHidden = vi.fn();
    startBarcodeScan(video(), { onIsbn: vi.fn(), onUnavailable: vi.fn(), onHidden });
    await flush();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    Reflect.deleteProperty(document, "visibilityState");
    expect(camera.stopped()).toBe(true);
    expect(onHidden).toHaveBeenCalledOnce();
  });

  it("a refused permission or no camera says it is unavailable", async () => {
    installCamera(async () => {
      throw new DOMException("denied", "NotAllowedError");
    });
    installDetector([]);
    const onUnavailable = vi.fn();
    startBarcodeScan(video(), { onIsbn: vi.fn(), onUnavailable });
    await flush();
    expect(onUnavailable).toHaveBeenCalledOnce();
  });

  it("no BarcodeDetector at the time of the scan says it is unavailable, and never opens the camera", async () => {
    const getUserMedia = installCamera(async () => fakeCamera().stream);
    const onUnavailable = vi.fn();
    startBarcodeScan(video(), { onIsbn: vi.fn(), onUnavailable });
    await flush();
    expect(onUnavailable).toHaveBeenCalledOnce();
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it("a frame the detector cannot read is skipped, the scan goes on", async () => {
    installCamera(async () => fakeCamera().stream);
    const { detect } = installDetector([]);
    detect.mockRejectedValueOnce(new Error("not ready")).mockResolvedValueOnce([{ format: "ean_13", rawValue: "9782070612758" }]);
    const onIsbn = vi.fn();
    startBarcodeScan(video(), { onIsbn, onUnavailable: vi.fn() });
    await flush();
    await vi.advanceTimersByTimeAsync(100);
    expect(onIsbn).toHaveBeenCalledExactlyOnceWith("9782070612758");
  });
});

describe("startBarcodeScan — review 15-10 round 1: a scan that cannot go on ends", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("a detector failing frame after frame stops the camera and says it is unavailable, once", async () => {
    const camera = fakeCamera();
    installCamera(async () => camera.stream);
    const { detect } = installDetector([]);
    detect.mockRejectedValue(new DOMException("unsupported", "NotSupportedError"));
    const onUnavailable = vi.fn();
    startBarcodeScan(video(), { onIsbn: vi.fn(), onUnavailable });
    await flush();
    await vi.advanceTimersByTimeAsync((SCAN_FAILED_FRAMES_MAX - 2) * 100);
    expect(onUnavailable).not.toHaveBeenCalled();
    expect(camera.stopped()).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(onUnavailable).toHaveBeenCalledOnce();
    expect(camera.stopped()).toBe(true);
    expect(detect).toHaveBeenCalledTimes(SCAN_FAILED_FRAMES_MAX);
    await vi.advanceTimersByTimeAsync(1000);
    expect(detect).toHaveBeenCalledTimes(SCAN_FAILED_FRAMES_MAX);
  });

  it("a frame read between failures starts the count again", async () => {
    installCamera(async () => fakeCamera().stream);
    const { detect } = installDetector([]);
    let calls = 0;
    detect.mockImplementation(async () => {
      calls += 1;
      if (calls % 10 === 0) return [];
      throw new Error("not ready");
    });
    const onUnavailable = vi.fn();
    startBarcodeScan(video(), { onIsbn: vi.fn(), onUnavailable });
    await flush();
    await vi.advanceTimersByTimeAsync(SCAN_FAILED_FRAMES_MAX * 300);
    expect(onUnavailable).not.toHaveBeenCalled();
  });

  it("the camera taken away (its track ended) stops the scan and says it is unavailable", async () => {
    const listeners: (() => void)[] = [];
    const track = { stop: vi.fn(), addEventListener: vi.fn((type: string, listener: () => void) => type === "ended" && listeners.push(listener)) };
    const stream = { getTracks: () => [track] } as unknown as MediaStream;
    installCamera(async () => stream);
    const { detect } = installDetector([]);
    const onUnavailable = vi.fn();
    const element = video();
    startBarcodeScan(element, { onIsbn: vi.fn(), onUnavailable });
    await flush();
    expect(listeners).toHaveLength(1);
    for (const listener of listeners) listener();
    expect(onUnavailable).toHaveBeenCalledOnce();
    expect(track.stop).toHaveBeenCalled();
    expect(element.srcObject).toBeNull();
    const reads = detect.mock.calls.length;
    await vi.advanceTimersByTimeAsync(1000);
    expect(detect.mock.calls.length).toBe(reads);
  });
});

describe("criterion 5: no frame leaves the browser", () => {
  it("the scan never sends anything: no request, no image made of a frame", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    vi.useFakeTimers();
    installCamera(async () => fakeCamera().stream);
    installDetector([[{ format: "ean_13", rawValue: "9782070612758" }]]);
    const onIsbn = vi.fn();
    startBarcodeScan(video(), { onIsbn, onUnavailable: vi.fn() });
    await flush();
    expect(onIsbn).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("the scanner's code has no way to send or copy a frame", () => {
    for (const file of ["lib/barcode-scan.ts", "components/seller/studio/isbn-scanner.tsx"]) {
      const source = readFileSync(join(__dirname, "..", file), "utf8");
      expect(source, file).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|toDataURL|toBlob|getImageData|MediaRecorder|<canvas|createElement\(["']canvas/);
    }
  });
});
