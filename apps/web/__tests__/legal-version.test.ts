import { TERMS_VERSION } from "@binah/shared";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import english from "../messages/en.json";
import french from "../messages/fr.json";

/**
 * Story 13-03: the version a reader accepted names one text. This pins the legal pages, both
 * languages, to the version in `packages/shared/src/terms.ts`.
 */
const PINNED: Record<string, string> = {
  "1": "458fc2e975c1d9ddb5c1833b1c661fb728cd945754c71e0e9202ce1ededba475",
};

describe("the legal texts and their version", () => {
  it("are those the version was published with", () => {
    const hash = createHash("sha256").update(JSON.stringify([french.legal, english.legal])).digest("hex");
    expect(
      hash,
      `The legal texts changed under TERMS_VERSION '${TERMS_VERSION}'. Already published: raise TERMS_VERSION and TERMS_DATE (docs/deployment.md, « Changer les conditions ») and pin "${hash}" for the new version. Not yet published: replace the pinned hash with it.`,
    ).toBe(PINNED[TERMS_VERSION]);
  });
});
