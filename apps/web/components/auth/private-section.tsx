import { SessionRefresh } from "@/components/auth/session-refresh";
import { requireSession } from "@/lib/session";

/**
 * The layout of a private section: its pages for a signed-in reader, otherwise a
 * refresh from the browser, or `/login?next=…` (`requireSession`).
 */
export async function PrivateSection({ section, children }: { section: string; children: React.ReactNode }) {
  const access = await requireSession(section);
  return access.user ? children : <SessionRefresh next={access.next} />;
}
