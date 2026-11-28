import { describe, expect, it } from "vitest";
import { edgeHeaders, visitorAddress } from "@/lib/edge";

describe("naming the visitor to the API", () => {
  it("reads the platform's address, x-real-ip first", () => {
    expect(visitorAddress(new Headers({ "x-real-ip": "41.202.1.7", "x-forwarded-for": "9.9.9.9" }))).toBe("41.202.1.7");
    expect(visitorAddress(new Headers({ "x-forwarded-for": "41.202.1.7, 10.0.0.1" }))).toBe("41.202.1.7");
    expect(visitorAddress(new Headers())).toBeNull();
  });

  it("replaces whatever the browser sent under the API's header names", () => {
    const forged = new Headers({ "x-real-ip": "41.202.1.7", "x-binah-client-ip": "6.6.6.6", "x-binah-edge": "guess" });
    const named = edgeHeaders(forged, "s3cret");
    expect(named.get("x-binah-client-ip")).toBe("41.202.1.7");
    expect(named.get("x-binah-edge")).toBe("s3cret");
  });

  it("without the shared secret, names no one and drops the forged headers", () => {
    const named = edgeHeaders(new Headers({ "x-real-ip": "41.202.1.7", "x-binah-client-ip": "6.6.6.6" }), undefined);
    expect(named.has("x-binah-client-ip")).toBe(false);
    expect(named.has("x-binah-edge")).toBe(false);
  });
});
