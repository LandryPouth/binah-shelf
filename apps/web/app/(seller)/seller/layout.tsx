import { RoleSection } from "@/components/auth/role-section";
import { SellerShell } from "@/components/shell/seller-shell";
import { routes } from "@/lib/navigation";

/**
 * Every /seller/* route, for sellers and admins only (checked on the server here, and
 * by `@Roles` on each seller API route). Anyone else signed in sees the « réservé aux
 * libraires » state, without the seller navigation.
 */
export default function SellerLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleSection section={routes.seller} roles={["SELLER", "ADMIN"]} space="seller">
      <SellerShell>{children}</SellerShell>
    </RoleSection>
  );
}
