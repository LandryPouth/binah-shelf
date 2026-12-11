import { ReaderShell } from "@/components/shell/reader-shell";
import { readCartCount } from "@/lib/cart-count-server";
import { getSessionUser } from "@/lib/session";

export default async function ReaderLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  // The bag's real count for the first paint (story 07-02); signed out, no call and no count.
  const cartCount = user ? await readCartCount() : null;
  return (
    <ReaderShell user={user ? { name: user.name } : null} emailUnconfirmed={user ? !user.emailVerified : false} cartCount={cartCount}>
      {children}
    </ReaderShell>
  );
}
