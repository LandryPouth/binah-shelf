import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { NOINDEX_METADATA } from "@/lib/seo";

vi.mock("@/lib/api", () => ({ api: {}, visitorApi: vi.fn() }));

const APP = join(import.meta.dirname, "../app/[locale]");

/** Every file under `dir`, relative to `app/[locale]`. */
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [relative(APP, join(dir, entry.name))],
  );
}

/** The private segments of story 14-06's spec, each by the file that carries its metadata. */
const PRIVATE: Record<string, string> = {
  "/fr/account": "(reader)/account/layout.tsx",
  "/en/cart": "(reader)/cart/layout.tsx",
  "/fr/orders": "(reader)/orders/layout.tsx",
  "/fr/shelf": "(reader)/shelf/layout.tsx",
  "/fr/seller/orders": "(seller)/seller/layout.tsx",
  "/fr/admin": "(admin)/admin/layout.tsx",
  "/fr/forgot-password (connexion)": "(connexion)/layout.tsx",
  "/fr/sell/onboarding": "(onboarding)/layout.tsx",
};

const metadataOf = async (file: string) => ((await import(/* @vite-ignore */ join(APP, file))) as { metadata?: unknown }).metadata;

describe("noindex on private pages (story 14-06)", () => {
  for (const [page, file] of Object.entries(PRIVATE)) {
    it(`${page}: <meta name="robots" content="noindex, nofollow"> (${file})`, async () => {
      expect(await metadataOf(file)).toEqual(NOINDEX_METADATA);
    });
  }

  it("every layout that gates a private section (PrivateSection) is noindex: a new one (checkout…) cannot forget it", async () => {
    const gated = files(APP).filter((file) => /(^|\/)layout\.tsx$/.test(file) && readFileSync(join(APP, file), "utf8").includes("<PrivateSection"));
    expect(gated.length).toBeGreaterThanOrEqual(4);
    for (const file of gated) expect(await metadataOf(file), file).toEqual(NOINDEX_METADATA);
  });

  it("a connexion page with its own metadata keeps noindex, nofollow", async () => {
    for (const file of files(APP).filter((f) => f.startsWith("(connexion)/") && f.endsWith("page.tsx"))) {
      const metadata = (await metadataOf(file)) as { robots?: unknown } | undefined;
      if (metadata) expect(metadata.robots, file).toEqual(NOINDEX_METADATA.robots);
    }
  });

  it("the public pages (home, book, shop, search) say nothing of robots: indexed", () => {
    for (const file of ["(reader)/page.tsx", "(reader)/books/[slug]/page.tsx", "(reader)/stores/[slug]/page.tsx", "(reader)/search/page.tsx", "(reader)/layout.tsx", "layout.tsx"]) {
      expect(readFileSync(join(APP, file), "utf8"), file).not.toMatch(/robots|NOINDEX/);
    }
  });
});
