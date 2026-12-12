import { ConnexionBackdrop } from "@/components/account/connexion-backdrop";
import { getSessionUser } from "@/lib/session";
import { NOINDEX_METADATA } from "@/lib/seo";

/** Sign-in pages: never indexed (story 14-06); a page may add its own `referrer`. */
export const metadata = NOINDEX_METADATA;

/** `/forgot-password`, `/reset-password`, `/confirm-email`, `/complete-email`: full pages of the Connexion boards, outside the reader shell. */
export default async function ConnexionLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  return <ConnexionBackdrop signedIn={user !== null}>{children}</ConnexionBackdrop>;
}
