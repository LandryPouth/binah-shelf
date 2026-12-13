import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import fr from "../messages/fr.json";
import en from "../messages/en.json";
import { codesWithoutMessage, listedCodes, type MessageTree, readText, routeCodes, sourceFiles, thrownCodes } from "./text-checks";

const API = join(import.meta.dirname, "..", "..", "api");
const WEB = join(import.meta.dirname, "..");
const ERROR_CODES = "src/common/errors/error-codes.ts";

describe("API error codes said in both languages (story 12-07)", () => {
  it("a code thrown with no errors.<CODE> message is named, per catalogue", () => {
    const source = "throw new ApiError(\n  HttpStatus.CONFLICT,\n  'NEW_CODE',\n  'Nouveau refus.',\n);";
    expect(thrownCodes(source)).toEqual(["NEW_CODE"]);
    expect(codesWithoutMessage(["CART_EMPTY", "NEW_CODE"], { "fr.json": { errors: { CART_EMPTY: "Vide" } }, "en.json": { errors: {} } })).toEqual([
      "NEW_CODE — no errors.NEW_CODE in fr.json",
      "CART_EMPTY — no errors.CART_EMPTY in en.json",
      "NEW_CODE — no errors.NEW_CODE in en.json",
    ]);
  });

  it("reads the list of error-codes.ts", () => {
    expect(listedCodes("export const API_ERROR_CODES = [\n  'A_CODE',\n  \"B_CODE\",\n] as const;")).toEqual(["A_CODE", "B_CODE"]);
  });

  it("every code of error-codes.ts has errors.<CODE> in fr.json and en.json", () => {
    const codes = listedCodes(readFileSync(join(API, ERROR_CODES), "utf8"));
    expect(codes.length).toBeGreaterThan(50);
    expect(codesWithoutMessage(codes, { "fr.json": fr as MessageTree, "en.json": en as MessageTree })).toEqual([]);
  });

  it("every `new ApiError(` code in apps/api/src is in error-codes.ts", () => {
    const listed = new Set(listedCodes(readFileSync(join(API, ERROR_CODES), "utf8")));
    const unlisted = sourceFiles(API, ["src"]).flatMap((file) =>
      thrownCodes(readText(API, file))
        .filter((code) => !listed.has(code))
        .map((code) => `${code} — thrown in apps/api/${file}, not in ${ERROR_CODES}`),
    );
    expect(unlisted).toEqual([]);
  });

  it("every code the web's own API routes answer has errors.<CODE> in fr.json and en.json", () => {
    expect(routeCodes('return NextResponse.json({ error: { code: "UPSTREAM_DOWN", message: "x" } });')).toEqual(["UPSTREAM_DOWN"]);
    const codes = [...new Set(sourceFiles(WEB, ["app/api"]).flatMap((file) => routeCodes(readText(WEB, file))))];
    expect(codes.length).toBeGreaterThan(0);
    expect(codesWithoutMessage(codes, { "fr.json": fr as MessageTree, "en.json": en as MessageTree })).toEqual([]);
  });
});
