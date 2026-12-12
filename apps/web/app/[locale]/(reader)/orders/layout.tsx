import { PrivateSection } from "@/components/auth/private-section";
import { routes } from "@/lib/navigation";
import { NOINDEX_METADATA } from "@/lib/seo";

/** A private page: never indexed (story 14-06), the list and each order's page alike (story 07-05). */
export const metadata = NOINDEX_METADATA;

export default function Layout({ children }: { children: React.ReactNode }) {
  return <PrivateSection section={routes.orders}>{children}</PrivateSection>;
}
