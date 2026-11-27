import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { pageExtensions } from "./lib/page-extensions.ts";

const withNextIntl = createNextIntlPlugin();

const nextConfig: NextConfig = {
  pageExtensions: pageExtensions(process.env.NODE_ENV),
  transpilePackages: ["@binah/ui", "@binah/shared", "@binah/openapi-client"],
  images: { remotePatterns: [{ protocol: "https", hostname: "res.cloudinary.com" }] },
};

export default withNextIntl(nextConfig);
