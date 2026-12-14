"use client";

import { useEffect } from "react";
import { recordBookView } from "@/lib/connected-home";

/**
 * Mounted on a book's page for a signed-in reader only (story 11-07, owner decision 5): tells the
 * API they opened it, once per page load (the API keeps one row a day). A signed-out visitor's
 * page never mounts it: nothing is recorded for them. Draws nothing.
 */
export function BookViewed({ slug }: { slug: string }) {
  useEffect(() => {
    recordBookView(slug);
  }, [slug]);
  return null;
}
