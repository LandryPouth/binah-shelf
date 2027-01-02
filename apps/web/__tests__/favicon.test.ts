import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** `app/favicon.ico` (story 13-07): without it a browser asking `/favicon.ico` gets a 404 in its console. */
describe("favicon.ico", () => {
  it("is an icon file holding the 16, 32 and 48 px icons, each an RGBA PNG", () => {
    const ico = readFileSync(path.join(__dirname, "..", "app", "favicon.ico"));
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2)]).toEqual([0, 1]);
    const entries = Array.from({ length: ico.readUInt16LE(4) }, (_, index) => {
      const at = 6 + index * 16;
      const png = ico.subarray(ico.readUInt32LE(at + 12));
      // PNG signature, then IHDR: width at 16, colour type at 25 (6 = RGBA, what Next's build reads).
      return { size: ico.readUInt8(at), signature: png.subarray(1, 4).toString(), width: png.readUInt32BE(16), colour: png.readUInt8(25) };
    });
    expect(entries).toEqual([16, 32, 48].map((size) => ({ size, signature: "PNG", width: size, colour: 6 })));
  });
});
