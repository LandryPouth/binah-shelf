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
    maxWorkers: 3,
    passWithNoTests: true,
  },
});
