import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import fr from "../messages/fr.json";
import en from "../messages/en.json";
import { codesWithoutMessage, listedCodes, type MessageTree, readText, sourceFiles, thrownCodes } from "./text-checks";

const API = join(import.meta.dirname, "..", "..", "api");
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
});
