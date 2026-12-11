import { ReaderShell } from "@/components/shell/reader-shell";
import { getSessionUser } from "@/lib/session";

export default async function ReaderLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  return (
    <ReaderShell user={user ? { name: user.name } : null} emailUnconfirmed={user ? !user.emailVerified : false}>
      {children}
    </ReaderShell>
  );
}
