import type { Metadata } from "next";
import { PrivateSection } from "@/components/auth/private-section";
import { routes } from "@/lib/navigation";

// A reader's orders are private: never indexed, the list and each order's page alike (story 07-05).
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <PrivateSection section={routes.orders}>{children}</PrivateSection>;
}
