import { PrivateSection } from "@/components/auth/private-section";
import { routes } from "@/lib/navigation";
import { NOINDEX_METADATA } from "@/lib/seo";

/** A private page: never indexed (story 14-06). */
export const metadata = NOINDEX_METADATA;

export default function Layout({ children }: { children: React.ReactNode }) {
  return <PrivateSection section={routes.checkout}>{children}</PrivateSection>;
}
