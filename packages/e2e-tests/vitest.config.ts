import { defineConfig } from "vitest/config";

/** The fixtures' unit specs (story 14-07): pure functions, no database, no browser, no network. */
export default defineConfig({
  test: {
    environment: "node",
    include: ["fixtures/**/*.spec.ts"],
  },
});
