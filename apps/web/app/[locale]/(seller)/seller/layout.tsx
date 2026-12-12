import type { Metadata } from "next";
import { NOINDEX_METADATA } from "@/lib/seo";
import { RoleSection } from "@/components/auth/role-section";
import { SellerShell } from "@/components/shell/seller-shell";
import { routes } from "@/lib/navigation";
import { readParcelCount } from "@/lib/seller-orders-server";

// The seller space is private: never indexed, « réservé » state included.
export const metadata: Metadata = NOINDEX_METADATA;

/**
 * Every /seller/* route, for sellers and admins only. This layout check is UX; the real
 * one is `@Roles` on each seller API route, and a seller page shows only data fetched
 * from those routes with the visitor's cookies (RULES.md). Anyone else signed in sees
 * the « réservé aux libraires » state, without the seller navigation. The « Colis » count (story
 * 07-06) is read here, so every seller page shows it; 0 for a shop not approved or on a failure.
 */
export default async function SellerLayout({ children }: { children: React.ReactNode }) {
  const parcels = await readParcelCount();
  return (
    <RoleSection section={routes.seller} roles={["SELLER", "ADMIN"]} space="seller">
      {(user) => (
        <SellerShell emailUnconfirmed={!user.emailVerified} parcels={parcels}>
          {children}
        </SellerShell>
      )}
    </RoleSection>
  );
}
