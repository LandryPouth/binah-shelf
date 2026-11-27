/**
 * File extensions Next.js reads as routes. `page.dev.tsx` (the /design gallery) is a route
 * only in development: a production build never sees it, so its code is not even bundled.
 */
export function pageExtensions(nodeEnv: string | undefined): string[] {
  const base = ["tsx", "ts", "jsx", "js"];
  return nodeEnv === "production" ? base : ["dev.tsx", ...base];
}
