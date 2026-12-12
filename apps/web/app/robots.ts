import type { MetadataRoute } from "next";
import { LOCALES } from "@/lib/locale";
import { isIndexedDeployment, type SeoEnv, siteUrl } from "@/lib/seo";

/**
 * Private paths (story 14-06): kept out of the index on the page too
 * (`NOINDEX_METADATA`), named here so the crawl budget goes to the public pages. Every page
 * carries its locale (`/fr/account`), and a robots rule matches from the start of the path:
 * each is written for every locale.
 */
const PRIVATE_PATHS = ["/account", "/cart", "/checkout", "/orders", "/shelf", "/seller", "/admin"];

/** `/robots.txt` for `env`: everything closed except on the production deployment (a preview is never indexed). */
export function robotsFor(env: SeoEnv): MetadataRoute.Robots {
  if (!isIndexedDeployment(env)) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", ...PRIVATE_PATHS.flatMap((path) => LOCALES.map((locale) => `/${locale}${path}`))],
    },
    sitemap: `${siteUrl(env)}/sitemap.xml`,
  };
}

export default function robots(): MetadataRoute.Robots {
  return robotsFor(process.env);
}
