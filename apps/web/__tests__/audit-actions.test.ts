import { AUDIT_ACTIONS, AUDIT_KINDS, HISTORICAL_AUDIT_ACTIONS, STORE_CHANGE_RULES } from "@binah/shared";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import en from "../messages/en.json";
import fr from "../messages/fr.json";
import { codeConstants, messageAt, type MessageTree, readText, sourceFiles, unresolvedAuditActions, writtenAuditCodes } from "./text-checks";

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

/** The values of `enum <name>` in the API's Prisma schema (the values a journal line can hold). */
function schemaEnum(name: string): string[] {
  const schema = readText(API, "prisma/schema.prisma");
  const body = new RegExp(`\\benum ${name} \\{([^}]*)\\}`).exec(schema)?.[1];
  if (!body) throw new Error(`no enum ${name} in schema.prisma`);
  return body.split("\n").map((row) => row.trim()).filter((row) => /^[A-Z][A-Z0-9_]*$/.test(row));
}

/** `journal.<path>` keys missing in a catalogue, the catalogue named. */
function missing(paths: readonly string[]): string[] {
  return Object.entries(CATALOGUES).flatMap(([name, tree]) => paths.filter((path) => messageAt(tree, `journal.${path}`) === undefined).map((path) => `journal.${path} — not in ${name}`));
}

describe("the overlay names every field and value the writers record (story 10-02, review 1)", () => {
  it("each field a writer records has journal.fields.<field> in fr.json and en.json", () => {
    // The fields of before / after, writer by writer: a shop's status and its owner's role (03-02, 03-04),
    // its page (STORE_CHANGE_RULES, 03-07 and 04-11), a check (03-04), a number (03-04), the switch (12-05),
    // a cover's ISBN (15-01), and what the past lines hold (04-05's references, 03-07's refused change).
    const fields = [
      ...STORE_CHANGE_RULES.fields,
      ...["status", "ownerRole", "check", "phone", "enabled", "isbn"],
      ...["title", "author", "publisher", "publishedYear", "pages", "language", "format", "rayon", "workStatus", "refusedIsbn", "fields"],
      // An undone line of the owner's money (story 08-16).
      ...["kind", "amountXaf", "yourShareXaf"],
    ];
    expect(missing(fields.map((field) => `fields.${field}`))).toEqual([]);
  });

  it("each enum value a writer records has journal.values.<field>.<VALUE> in fr.json and en.json", () => {
    const values: Record<string, string[]> = {
      status: [...schemaEnum("StoreStatus"), ...schemaEnum("CoverStatus"), "PENDING_REVIEW"],
      ownerRole: schemaEnum("Role"),
      city: schemaEnum("City"),
      activityType: schemaEnum("StoreActivityType"),
      specialities: schemaEnum("StoreSpeciality"),
      format: schemaEnum("BookFormat"),
      rayon: schemaEnum("Rayon"),
      kind: schemaEnum("OwnerEntryKind"),
    };
    expect(values.city!.length).toBeGreaterThan(3);
    expect(missing(Object.entries(values).flatMap(([field, list]) => list.map((value) => `values.${field}.${value}`)))).toEqual([]);
  });
});

describe("historical codes and codes the scan cannot read (story 10-02, review 1)", () => {
  it("every historical code is named in both languages, has no kind, and is written by no code any more", () => {
    expect(actionsWithoutMessage(HISTORICAL_AUDIT_ACTIONS, CATALOGUES)).toEqual([]);
    expect(HISTORICAL_AUDIT_ACTIONS.filter((code) => Object.hasOwn(AUDIT_KINDS, code))).toEqual([]);
    const written = new Set(writtenCodes().map(({ code }) => code));
    expect(HISTORICAL_AUDIT_ACTIONS.filter((code) => written.has(code))).toEqual([]);
  });

  it("an action the scan cannot read is one it knows; any other one fails, named", () => {
    expect(unresolvedAuditActions("await this.audit.record(tx, { action: decision.action, subjectType: 'Store' });")).toEqual(["decision.action"]);
    expect(unresolvedAuditActions("await this.audit.record(tx, { action: seen ? SEEN : CLEARED });\ntype D = { action: string; to: X };")).toEqual([]);
    // shop-review.service.ts: `decide` records `decision.action`; every Decision it gets is built in the
    // same file with `action: 'SHOP_…'`, which the scan reads there.
    // shop-suspension.service.ts (story 10-03): `move` records `step.action`; both steps are built in the
    // same file with `action: 'SHOP_SUSPENDED'` / `'SHOP_REINSTATED'`, which the scan reads there.
    const known = ["src/shops/shop-review.service.ts: decision.action", "src/shops/shop-suspension.service.ts: step.action"];
    const files = sourceFiles(API, ["src"]).filter((file) => !file.endsWith(".spec.ts"));
    const found = files.flatMap((file) => unresolvedAuditActions(readText(API, file)).map((expression) => `${file}: ${expression}`));
    expect(found).toEqual(known);
  });
});

/** The codes of `type <name> = 'A' | 'B'` in a file of the API. */
function unionCodes(file: string, name: string): string[] {
  const body = new RegExp(`\\btype ${name} = ([^;]+);`).exec(readText(API, file))?.[1];
  if (!body) throw new Error(`no type ${name} in ${file}`);
  return [...body.matchAll(/'([A-Z_]+)'/g)].map((found) => found[1]!);
}

describe("the journal says why money stopped, waited or failed, never as a raw code (story 08-19)", () => {
  it("every cause of the money going out has journal.values.cause.<CODE> in fr.json and en.json", () => {
    const rule = "src/payments/disbursements/disbursement-rule.ts";
    const codes = [...unionCodes(rule, "GateStopCode"), ...unionCodes(rule, "HeldReason"), ...unionCodes(rule, "FailedReason")];
    for (const code of ["CEILING", "UNKNOWN_ANSWER", "ORIGIN_REFUSED", "BAD_NUMBER"]) expect(codes).toContain(code);
    expect(missing(codes.map((code) => `values.cause.${code}`))).toEqual([]);
  });
});
