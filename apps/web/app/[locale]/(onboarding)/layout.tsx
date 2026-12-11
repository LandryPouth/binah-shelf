import type { Metadata } from "next";
import { PrivateSection } from "@/components/auth/private-section";
import { ReaderShell } from "@/components/shell/reader-shell";
import { routes } from "@/lib/navigation";
import { getSessionUser } from "@/lib/session";

// An application is private: never indexed.
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * « Ouvrir ma boutique » (`/sell/onboarding`), for any signed-in account: an applicant is
 * still a reader, so it lives outside `/seller/*` (gated to SELLER/ADMIN). Signed out: a
 * refresh or `/login?next=` (`PrivateSection`). The page draws the steps (story 03-03).
 */
export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  return (
    <ReaderShell user={user ? { name: user.name } : null} emailUnconfirmed={user ? !user.emailVerified : false}>
      <PrivateSection section={routes.sellOnboarding}>{children}</PrivateSection>
    </ReaderShell>
  );
}
