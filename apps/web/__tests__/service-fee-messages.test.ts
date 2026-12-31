import { describe, expect, it } from "vitest";
import en from "../messages/en.json";
import fr from "../messages/fr.json";

/** Every sentence of a catalogue with its key path. */
function sentences(node: unknown, path = ""): [string, string][] {
  if (typeof node === "string") return [[path, node]];
  return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) => sentences(value, path ? `${path}.${key}` : key));
}

/**
 * Story 08-03, criterion 10: no screen still says no fee is added, nor names a commission taken
 * from the shop. Two sentences keep the word and stay true: « no commission on delivery » (the fee
 * is never on delivery) and the guichet's own words for our commission and its rate change (story
 * 08-12: the owner sets it there, it says nothing of who pays it). The legal terms
 * (`legal.`, story 13-03) are left out: changing them asks every account to accept them again, the
 * owner's decision. `{rate}` is kept in the three seller texts that show the shop's share the owner
 * set, only while that share is above 0 (story 08-12).
 */
const KEPT = ["help.faq.items.delivery.a", "adminSettings.commission", "adminSettings.example.commission", "journal.fields.commissionRateBps", "sell.tariff.sharedTitleEnd", "listingForm.preview.receiveLess", "help.sellers.items.commission.shared"];

describe("the catalogues after the service fee", () => {
  it.each([
    ["fr", fr, /commission|\{rate\}|aucuns? frais (n’est |n'est )?ajout|sans frais ajout/i],
    ["en", en, /commission|\{rate\}|no fees? (is |are )?added|no extra fee/i],
  ])("%s says neither", (_locale, catalogue, stale) => {
    expect(sentences(catalogue).filter(([path, text]) => !path.startsWith("legal.") && !KEPT.includes(path) && stale.test(text))).toEqual([]);
  });
});
