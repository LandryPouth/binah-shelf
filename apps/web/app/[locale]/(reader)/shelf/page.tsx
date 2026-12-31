import { SessionRefresh } from "@/components/auth/session-refresh";
import { TermsPending } from "@/components/legal/terms-pending";
import { ShelfView } from "@/components/shelf/shelf-view";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { requireSession } from "@/lib/session";
import { firstName, readShelf } from "@/lib/shelf";

/**
 * `/shelf`, « Mon étagère » (story 06-06). The layout's guard does not re-run on a soft
 * navigation: the page checks the session itself, beside its data, which comes from
 * `/v1/shelf` with the visitor's cookies, keyed on their session.
 */
export default async function ShelfPage() {
  const access = await requireSession(routes.shelf);
  if (!access.user) return <SessionRefresh next={access.next} />;
  if (access.user.termsAccepted === false) return <TermsPending />;

  const shelf = await readShelf(await visitorApi());
  // Signed out between the guard and the data (revoked, expired): the browser renews or signs in.
  if (shelf.signedOut) return <SessionRefresh next={routes.shelf} />;
  return (
    <ClientMessages segment="shelf">
      <ShelfView userId={access.user.id} firstName={firstName(access.user.name)} items={shelf.items} />
    </ClientMessages>
  );
}
