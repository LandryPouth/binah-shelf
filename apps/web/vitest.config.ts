import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // The package's "./globals.css" export, ahead of the source alias below.
      "@binah/ui/globals.css": path.resolve(__dirname, "../../packages/ui/src/styles/globals.css"),
      "@": path.resolve(__dirname, "."),
      "@binah/shared": path.resolve(__dirname, "../../packages/shared/src"),
      "@binah/ui": path.resolve(__dirname, "../../packages/ui/src"),
      "@binah/openapi-client": path.resolve(__dirname, "../../packages/openapi-client/src"),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./__tests__/setup.ts"],
    include: ["__tests__/**/*.test.{ts,tsx}"],
    restoreMocks: true,
    testTimeout: 20_000,
    // CI runners have 4 vCPUs: 2 workers keep timing-sensitive focus tests from starving (05/12).
    maxWorkers: process.env.CI ? 2 : 3,
    passWithNoTests: true,
    // next-intl's ESM imports `next/server` and `next/navigation` without an extension, which
    // Node cannot resolve on its own; inlined, Vite resolves them, and a test's `vi.mock` of
    // `next/navigation` reaches the locale-aware router of `i18n/navigation.ts` too (story 12-01).
    server: { deps: { inline: ["next-intl"] } },
  },
});
