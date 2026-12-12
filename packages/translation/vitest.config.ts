import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    // The React label needs a DOM; the core and the server module run the same in it.
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    // Never DeepL from a test, even with a key in an app's .env.
    env: { DEEPL_API_KEY: "" },
  },
});
