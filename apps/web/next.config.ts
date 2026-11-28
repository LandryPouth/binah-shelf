import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { pageExtensions } from "./lib/page-extensions.ts";

const withNextIntl = createNextIntlPlugin();

const nextConfig: NextConfig = {
  pageExtensions: pageExtensions(process.env.NODE_ENV),
  transpilePackages: ["@binah/ui", "@binah/shared", "@binah/openapi-client"],
  images: { remotePatterns: [{ protocol: "https", hostname: "res.cloudinary.com" }] },
  // Dev only: the Android emulator reaches the dev server through 10.0.2.2. Without this, Next
  // refuses its dev resources and the page never hydrates (no tap works). Ignored by `next build`.
  allowedDevOrigins: ["10.0.2.2"],
};

export default withNextIntl(nextConfig);
