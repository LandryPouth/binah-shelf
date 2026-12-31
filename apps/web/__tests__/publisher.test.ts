// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assertPublisherIdentity, missingPublisherFields, type Publisher, PUBLISHER } from "@/lib/publisher";

/** Story 13-03: a production build refuses the publisher's placeholders, naming each field. */
const production = { VERCEL: "1", VERCEL_ENV: "production", NEXT_PUBLIC_SITE_URL: "https://www.binah.test" };
const filled: Publisher = {
  name: "Une personne",
  address: "Une adresse",
  publicationDirector: "Une personne",
  contact: "contact@binah.test",
  lawyerReviewedOn: null,
};

describe("the publisher's identity", () => {
  it("is all placeholders until the owner gives it: nothing is invented", () => {
    expect(missingPublisherFields(PUBLISHER)).toEqual(["name", "address", "publicationDirector", "contact"]);
    expect(PUBLISHER.lawyerReviewedOn).toBeNull();
  });

  it("a Vercel production build with placeholders fails, naming the fields", () => {
    expect(() => assertPublisherIdentity(production)).toThrow(/publisher\.ts.*name, address, publicationDirector, contact/);
  });

  it("names only the fields still empty, a blank one included", () => {
    expect(() => assertPublisherIdentity(production, { ...filled, address: "  ", contact: null })).toThrow(/: address, contact\./);
  });

  it("passes once every field is filled, lawyer's review or not", () => {
    expect(() => assertPublisherIdentity(production, filled)).not.toThrow();
  });

  it("checks nothing off Vercel, on a preview, or for CI's example site (a reserved .invalid name)", () => {
    expect(() => assertPublisherIdentity({ NODE_ENV: "production" })).not.toThrow();
    expect(() => assertPublisherIdentity({ ...production, VERCEL_ENV: "preview" })).not.toThrow();
    expect(() => assertPublisherIdentity({ ...production, NEXT_PUBLIC_SITE_URL: "https://www.example.invalid" })).not.toThrow();
    // Only that reserved ending: a real site never passes by holding the word.
    expect(() => assertPublisherIdentity({ ...production, NEXT_PUBLIC_SITE_URL: "https://invalid.binah.test" })).toThrow();
  });
});

describe("next.config.ts", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("stops a production build on the placeholders, once every variable is there", async () => {
    const example = readFileSync(path.resolve(__dirname, "../../../ci/production.example.env"), "utf8");
    for (const line of example.split("\n").filter((entry) => entry.trim() && !entry.startsWith("#"))) {
      vi.stubEnv(line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1));
    }
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.binah.test");
    vi.resetModules();
    await expect(import("../next.config")).rejects.toThrow(/publisher\.ts.*name, address, publicationDirector, contact/);
  });
});
