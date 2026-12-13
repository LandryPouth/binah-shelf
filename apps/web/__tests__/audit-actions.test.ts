import { AUDIT_ACTIONS } from "@binah/shared";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import en from "../messages/en.json";
import fr from "../messages/fr.json";
import { codeConstants, messageAt, type MessageTree, readText, sourceFiles, writtenAuditCodes } from "./text-checks";

const API = join(import.meta.dirname, "..", "..", "api");
const CATALOGUES = { "fr.json": fr as MessageTree, "en.json": en as MessageTree };

/** Codes without `journal.actions.<CODE>` in a catalogue, the catalogue named. */
function actionsWithoutMessage(codes: readonly string[], catalogues: Record<string, MessageTree>): string[] {
  return Object.entries(catalogues).flatMap(([name, tree]) =>
    codes.filter((code) => messageAt(tree, `journal.actions.${code}`) === undefined).map((code) => `${code} — no journal.actions.${code} in ${name}`),
  );
}

/** Every audit code the API writes, with the file that writes it. */
function writtenCodes(): { code: string; file: string }[] {
  const files = sourceFiles(API, ["src"]).filter((file) => !file.endsWith(".spec.ts"));
  const constants = new Map(files.flatMap((file) => [...codeConstants(readText(API, file))]));
  return files.flatMap((file) => writtenAuditCodes(readText(API, file), constants).map((code) => ({ code, file })));
}

describe("the journal names every audit code, in both languages (story 10-02)", () => {
  it("a code with no journal.actions.<CODE> message is named, per catalogue", () => {
    expect(actionsWithoutMessage(["SHOP_APPROVED", "NEW_AUDIT_CODE"], { "fr.json": { journal: { actions: { SHOP_APPROVED: "Validée" } } }, "en.json": {} })).toEqual([
      "NEW_AUDIT_CODE — no journal.actions.NEW_AUDIT_CODE in fr.json",
      "SHOP_APPROVED — no journal.actions.SHOP_APPROVED in en.json",
      "NEW_AUDIT_CODE — no journal.actions.NEW_AUDIT_CODE in en.json",
    ]);
  });

  it("reads the codes a file writes: literals, constants, a choice between two; nothing from a file that never records", () => {
    const constants = new Map([["SEEN", "A_SEEN"], ["CLEARED", "A_CLEARED"]]);
    const source = "await this.audit.record(tx, {\n  action: 'NEW_AUDIT_CODE',\n});\nawait this.audit.record(tx, { action: seen ? SEEN : CLEARED, subjectType: 'Store' });";
    expect(writtenAuditCodes(source, constants)).toEqual(["NEW_AUDIT_CODE", "A_SEEN", "A_CLEARED"]);
    expect(writtenAuditCodes("send({ action: 'NOT_AUDIT' })", constants)).toEqual([]);
    expect(codeConstants("export const PHONE_DONE = 'PHONE_CALLBACK_DONE';\nconst lower = 'x';")).toEqual(new Map([["PHONE_DONE", "PHONE_CALLBACK_DONE"]]));
  });

  it("every code of AUDIT_ACTIONS has journal.actions.<CODE> in fr.json and en.json", () => {
    expect(AUDIT_ACTIONS.length).toBeGreaterThan(10);
    expect(actionsWithoutMessage(AUDIT_ACTIONS, CATALOGUES)).toEqual([]);
  });

  it("every code apps/api/src writes to the audit log is in AUDIT_ACTIONS", () => {
    const written = writtenCodes();
    // The writers known today, so a scan that reads nothing cannot pass.
    for (const code of ["SHOP_APPROVED", "SHOP_CHECK_SEEN", "PHONE_CALLBACK_DONE", "TRANSLATION_SWITCHED", "EDITION_COVER_REMOVED"])
      expect(written.map((line) => line.code)).toContain(code);
    const known = new Set<string>(AUDIT_ACTIONS);
    expect(written.filter(({ code }) => !known.has(code)).map(({ code, file }) => `${code} — written in apps/api/${file}, not in AUDIT_ACTIONS (packages/shared/src/audit.ts)`)).toEqual([]);
  });
});
