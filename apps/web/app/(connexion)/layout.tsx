import { ConnexionBackdrop } from "@/components/account/connexion-backdrop";
import { getSessionUser } from "@/lib/session";

/** `/forgot-password`, `/reset-password`, `/confirm-email`, `/complete-email`: full pages of the Connexion boards, outside the reader shell. */
export default async function ConnexionLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  return <ConnexionBackdrop signedIn={user !== null}>{children}</ConnexionBackdrop>;
}
