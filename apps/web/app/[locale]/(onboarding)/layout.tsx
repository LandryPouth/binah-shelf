import type { Metadata } from "next";
import { NOINDEX_METADATA } from "@/lib/seo";
import { PrivateSection } from "@/components/auth/private-section";
import { ReaderShell } from "@/components/shell/reader-shell";
import { readCartCount } from "@/lib/cart-count-server";
import { routes } from "@/lib/navigation";
import { getSessionUser } from "@/lib/session";

// An application is private: never indexed.
export const metadata: Metadata = NOINDEX_METADATA;

/**
 * « Ouvrir ma boutique » (`/sell/onboarding`), for any signed-in account: an applicant is
 * still a reader, so it lives outside `/seller/*` (gated to SELLER/ADMIN). Signed out: a
 * refresh or `/login?next=` (`PrivateSection`). The page draws the steps (story 03-03).
 */
export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  // The reader's bag shows its real count here too (story 07-02).
  const cartCount = user ? await readCartCount() : null;
  return (
    <ReaderShell user={user ? { name: user.name } : null} emailUnconfirmed={user ? !user.emailVerified : false} cartCount={cartCount}>
      <PrivateSection section={routes.sellOnboarding}>{children}</PrivateSection>
    </ReaderShell>
  );
}
