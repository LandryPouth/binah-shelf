import { describe, expect, it } from "vitest";
import { withinBudget } from "./budgets.js";

const budget = { appDailyCharacters: 1_000, authorDailyCharacters: 300 };

describe("withinBudget (story 12-05, R5)", () => {
  it("an author over its daily budget is left out, another author is still served", () => {
    const allowed = withinBudget(
      [
        { author: "store:a", characters: 100 },
        { author: "store:b", characters: 100 },
      ],
      { app: 200, byAuthor: new Map([["store:a", 250]]) },
      budget,
    );
    expect(allowed).toEqual([false, true]);
  });

  it("counts what this request already plans: the second text of the same author may pass the line", () => {
    const allowed = withinBudget(
      [
        { author: "store:a", characters: 200 },
        { author: "store:a", characters: 200 },
      ],
      { app: 0, byAuthor: new Map() },
      budget,
    );
    expect(allowed).toEqual([true, false]);
  });

  it("the app's daily ceiling stops every author", () => {
    const allowed = withinBudget(
      [
        { author: "store:a", characters: 50 },
        { author: "store:b", characters: 50 },
      ],
      { app: 960, byAuthor: new Map() },
      budget,
    );
    expect(allowed).toEqual([false, false]);
  });

  it("exactly at the limit still passes", () => {
    expect(withinBudget([{ author: "store:a", characters: 300 }], { app: 0, byAuthor: new Map() }, budget)).toEqual([true]);
  });
});
