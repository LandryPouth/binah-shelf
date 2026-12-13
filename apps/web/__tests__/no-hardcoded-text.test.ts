import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXCLUDED_FOLDERS, HARDCODED_TEXT_EXCEPTIONS, INTL_MODULES } from "./hardcoded-text-exceptions";
import { type Finding, readText, scanSource, sourceFiles } from "./text-checks";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const FOLDERS = ["apps/web/app", "apps/web/components", "apps/web/lib", "packages/ui/src/components", "packages/ui/src/hooks", "packages/ui/src/lib"];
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
      "<p>{t('cart.title')} · {count}</p>;",
    ].join("\n");
    expect(scanSource("x.tsx", source).map(show)).toEqual([
      "x.tsx:1 — Votre e-mail",
      "x.tsx:1 — Fermer le menu",
      "x.tsx:1 — livres pour vous",
      "x.tsx:2 — Impossible de payer la commande",
    ]);
  });

  it("reads a string written in braces among JSX children, ternaries and templates too", () => {
    const source = [
      '<span>{"Réessayer plus tard"}</span>;',
      '<span>{ok ? "Enregistré" : "Échec"}</span>;',
      "<p>{`Réessayer`}</p>;",
      '<>{"—"}{" "}{"?"}{"✓"}</>;',
    ].join("\n");
    expect(scanSource("x.tsx", source).map(show)).toEqual([
      "x.tsx:1 — Réessayer plus tard",
      "x.tsx:2 — Enregistré",
      "x.tsx:2 — Échec",
      "x.tsx:3 — Réessayer",
    ]);
  });

  it("any word written as JSX text is named, French without accents and English too", () => {
    const source = ["<button>Annuler</button>;", "<h1>Mon panier</h1>;", "<h1>Your cart</h1>;", "<p>{n} · {m} — ✓ ?</p>;"].join("\n");
    expect(scanSource("x.tsx", source).map(show)).toEqual(["x.tsx:1 — Annuler", "x.tsx:2 — Mon panier", "x.tsx:3 — Your cart"]);
  });

  it("reads every prop's literal text, toast options and aliases, and the page metadata", () => {
    const source = [
      'import { toast as notify } from "sonner";',
      'toast.success(t("ok"), { description: "Vérifiez votre téléphone" });',
      'toast.promise(p, { success: "Commande envoyée" });',
      'notify.error("Paiement refusé");',
      '<Section heading="Vos commandes" description="Toutes vos commandes" aria-description="Liste des livres" className="les-x" href="/les" variant="ghost" />;',
      'export const metadata = { title: "Mes commandes", description: "Suivez vos livres" };',
    ].join("\n");
    expect(scanSource("x.tsx", source).map(show)).toEqual([
      "x.tsx:2 — Vérifiez votre téléphone",
      "x.tsx:3 — Commande envoyée",
      "x.tsx:4 — Paiement refusé",
      "x.tsx:5 — Vos commandes",
      "x.tsx:5 — Toutes vos commandes",
      "x.tsx:5 — Liste des livres",
      "x.tsx:6 — Mes commandes",
      "x.tsx:6 — Suivez vos livres",
    ]);
  });

  it('flags "fr-FR", a bare toLocale*() and Intl.* outside the format modules', () => {
    const source = [
      'price.toLocaleString("fr-FR");',
      "date.toLocaleDateString();",
      "n.toLocaleString(locale);",
      "new Intl.NumberFormat(locale);",
      "d?.toLocaleDateString();",
      "d.toLocaleDateString(undefined, { day: 'numeric' });",
      'n.toLocaleString("fr");',
      'n.toLocaleString("fr-CM");',
      "const { NumberFormat } = Intl;",
      "let options: Intl.DateTimeFormatOptions;",
      'n.toLocaleString("fr-fr");',
      'n.toLocaleString("en-US");',
      "n.toLocaleString(`fr-CM`);",
    ].join("\n");
    expect(scanSource("lib/price.ts", source).map(show)).toEqual([
      'lib/price.ts:1 — "fr-FR"',
      "lib/price.ts:2 — toLocaleDateString() without a locale",
      "lib/price.ts:4 — Intl.NumberFormat",
      "lib/price.ts:5 — toLocaleDateString() without a locale",
      "lib/price.ts:6 — toLocaleDateString() without a locale",
      'lib/price.ts:7 — toLocaleString("fr")',
      'lib/price.ts:8 — toLocaleString("fr-CM")',
      "lib/price.ts:9 — Intl",
      'lib/price.ts:11 — toLocaleString("fr-fr")',
      'lib/price.ts:12 — toLocaleString("en-US")',
      'lib/price.ts:13 — toLocaleString("fr-CM")',
    ]);
    expect(scanSource("lib/format.ts", "new Intl.NumberFormat(locale);", { intlAllowed: true })).toEqual([]);
  });

  it("reads what a prop holds: a toast in onClick, JSX in fallback or render, a locale", () => {
    const source = [
      '<Button onClick={() => toast.error("Paiement refusé")} />;',
      "<Suspense fallback={<p>Chargement en cours</p>} />;",
      "<List render={(x) => <li>Aucun livre</li>} />;",
      "<Total value={n.toLocaleString()} />;",
      '<DatePicker locale="fr-FR" />;',
      "<Price format={new Intl.NumberFormat(l)} />;",
    ].join("\n");
    expect(scanSource("x.tsx", source).map(show)).toEqual([
      "x.tsx:1 — Paiement refusé",
      "x.tsx:2 — Chargement en cours",
      "x.tsx:3 — Aucun livre",
      "x.tsx:4 — toLocaleString() without a locale",
      'x.tsx:5 — "fr-FR"',
      "x.tsx:6 — Intl.NumberFormat",
    ]);
  });

  it("reads what generateMetadata returns, not what other functions return", () => {
    const source = [
      "export async function generateMetadata() {",
      '  const helper = () => { return { title: "Ignorée ici" }; };',
      '  return { title: "Mes commandes", description: t("x") };',
      "}",
      'export const generateMetadata2 = () => ({ title: "Votre panier" });',
      'function other() { return { title: "Les livres" }; }',
    ].join("\n");
    expect(scanSource("x.tsx", source).map(show)).toEqual(["x.tsx:3 — Mes commandes"]);
    const arrow = 'export const generateMetadata = async () => ({ title: "Votre panier" });';
    expect(scanSource("x.tsx", arrow).map(show)).toEqual(["x.tsx:1 — Votre panier"]);
  });

  it("closes the review 3 bypasses: Intl through globalThis or window, a namespace toast, String(\"…\")", () => {
    const source = [
      'import * as sonner from "sonner";',
      "export function Price({ value }: { value: number }) {",
      "  const a = globalThis.Intl.NumberFormat();",
      "  const b = window.Intl.DateTimeFormat();",
      '  const c = Intl["NumberFormat"];',
      '  sonner.toast.error("Paiement refusé");',
      '  sonner.toast("Commande envoyée");',
      '  return <p>{String("Réessayer")}</p>;',
      "}",
    ].join("\n");
    expect(scanSource("components/price.tsx", source).map(show)).toEqual([
      "components/price.tsx:3 — globalThis.Intl",
      "components/price.tsx:4 — window.Intl",
      "components/price.tsx:5 — Intl.NumberFormat",
      "components/price.tsx:6 — Paiement refusé",
      "components/price.tsx:7 — Commande envoyée",
      "components/price.tsx:8 — Réessayer",
    ]);
    expect(scanSource("lib/format.ts", "export const f = globalThis.Intl.NumberFormat;", { intlAllowed: true })).toEqual([]);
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
