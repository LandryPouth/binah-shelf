import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXCLUDED_FOLDERS, HARDCODED_TEXT_EXCEPTIONS, INTL_MODULES } from "./hardcoded-text-exceptions";
import { type Finding, readText, scanSource, sourceFiles } from "./text-checks";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const FOLDERS = ["apps/web/app", "apps/web/components", "apps/web/lib", "packages/ui/src/components"];
const show = (f: Finding) => `${f.file}:${f.line} — ${f.text}`;

describe("no hard-coded French in a component (story 12-07)", () => {
  it("names the file and line of French JSX text; the same words in a comment pass", () => {
    const source = [
      "// Réessayer plus tard : le bouton",
      "/* vous et votre panier */",
      "export function Retry() {",
      "  return <span>Réessayer plus tard</span>;",
      "}",
    ].join("\n");
    expect(scanSource("components/retry.tsx", source).map(show)).toEqual(["components/retry.tsx:4 — Réessayer plus tard"]);
    expect(scanSource("components/retry.tsx", "// Réessayer plus tard\nexport const a = 1;\n")).toEqual([]);
  });

  it("reads the text props and toasts, French words without accents too; English and keys pass", () => {
    const source = [
      'const a = <input placeholder="Votre e-mail" aria-label={open ? "Fermer le menu" : "Open"} title={`${n} livres pour vous`} />;',
      'toast.error("Impossible de payer la commande");',
      'toast(t("saved"));',
      '<img alt="Cover of the book" label="Close" data-x="les autres" />;',
      "<p>{t('cart.title')} Books for you</p>;",
    ].join("\n");
    expect(scanSource("x.tsx", source).map(show)).toEqual([
      "x.tsx:1 — Votre e-mail",
      "x.tsx:1 — Fermer le menu",
      "x.tsx:1 — livres pour vous",
      "x.tsx:2 — Impossible de payer la commande",
    ]);
  });

  it('flags "fr-FR", a bare toLocale*() and Intl.* outside the format modules', () => {
    const source = [
      'price.toLocaleString("fr-FR");',
      "date.toLocaleDateString();",
      "n.toLocaleString(locale);",
      "new Intl.NumberFormat(locale);",
    ].join("\n");
    expect(scanSource("lib/price.ts", source).map(show)).toEqual([
      'lib/price.ts:1 — "fr-FR"',
      "lib/price.ts:2 — toLocaleDateString() without a locale",
      "lib/price.ts:4 — Intl.NumberFormat",
    ]);
    expect(scanSource("lib/format.ts", "new Intl.NumberFormat(locale);", { intlAllowed: true })).toEqual([]);
  });

  it("every exception and format module has its reason", () => {
    for (const line of [...HARDCODED_TEXT_EXCEPTIONS, ...INTL_MODULES]) expect([line.file, line.reason.trim().length > 10]).toEqual([line.file, true]);
    for (const line of EXCLUDED_FOLDERS) expect([line.folder, line.reason.trim().length > 10]).toEqual([line.folder, true]);
  });

  it("app/, components/, lib/ and packages/ui write no French and no locale of their own", () => {
    const intl = new Set(INTL_MODULES.map((m) => m.file));
    const read = (file: string) => !EXCLUDED_FOLDERS.some((excluded) => file.startsWith(`${excluded.folder}/`));
    const findings = sourceFiles(ROOT, FOLDERS).filter(read).flatMap((file) => scanSource(file, readText(ROOT, file), { intlAllowed: intl.has(file) }));
    const excepted = (f: Finding) => HARDCODED_TEXT_EXCEPTIONS.some((e) => e.file === f.file && e.text === f.text);
    expect(findings.filter((f) => !excepted(f)).map(show)).toEqual([]);
    const stale = HARDCODED_TEXT_EXCEPTIONS.filter((e) => !findings.some((f) => f.file === e.file && f.text === e.text));
    expect(stale.map((e) => `${e.file} — ${e.text} (no longer found: remove the line)`)).toEqual([]);
  });
});
