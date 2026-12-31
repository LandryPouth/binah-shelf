import { expect, it } from "vitest";
import nextConfig from "../next.config";

it("a proxied « Payer » outlives the API's 30 s wait for the payment provider (story 08-01)", async () => {
  const config = typeof nextConfig === "function" ? await (nextConfig as (phase: string, ctx: object) => unknown)("phase-production-server", { defaultConfig: {} }) : nextConfig;
  expect((config as { experimental?: { proxyTimeout?: number } }).experimental?.proxyTimeout).toBeGreaterThan(35_000);
});
