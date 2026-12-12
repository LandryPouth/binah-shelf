import { PlaceholderPage } from "@/components/shell/placeholder-page";
import type { Metadata } from "next";
import { pageAlternates } from "@/lib/seo";
import { routes } from "@/lib/navigation";

/** Canonical and hreflang alternates (story 12-03); the title is the layout's. */
export function generateMetadata(): Promise<Metadata> {
  return pageAlternates(routes.help);
}

export default function HelpPage() {
  return <PlaceholderPage page="help" />;
}
