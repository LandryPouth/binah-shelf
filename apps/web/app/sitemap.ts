import type { MetadataRoute } from "next";
import { api } from "@/lib/api";
import { buildSitemap } from "@/lib/sitemap";

// Read again at most once an hour (`SITEMAP_REVALIDATE_S`), never frozen at the build.
export const revalidate = 3600;

export default function sitemap(): Promise<MetadataRoute.Sitemap> {
  return buildSitemap(api);
}
