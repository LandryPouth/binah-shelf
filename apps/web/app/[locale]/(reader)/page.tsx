import type { ConnectedHome as ConnectedHomeData } from "@binah/openapi-client";
import type { Metadata } from "next";
import { ConnectedHome } from "@/components/connected-home/connected-home";
import { PublicHome } from "@/components/home/public-home";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { readConnectedHome } from "@/lib/connected-home";
import { getSessionUser } from "@/lib/session";
import { pageAlternates } from "@/lib/seo";

/** Canonical and hreflang alternates (story 12-03); the title is the layout's. */
export function generateMetadata(): Promise<Metadata> {
  return pageAlternates("/");
}

/**
 * The signed-in reader's home (story 11-07), or null: signed out (no call to `/v1/me/home`), or
 * the API failed (logged), and the public home stands in rather than an error page. An account with
 * the terms still to accept (story 13-03) reads the public home behind the acceptance step.
 */
async function connectedHomeOrNull(): Promise<ConnectedHomeData | null> {
  const user = await getSessionUser();
  if (!user || user.termsAccepted === false) return null;
  try {
    const read = await readConnectedHome(await visitorApi());
    return read.signedOut ? null : read.home;
  } catch (error) {
    console.error("home: GET /v1/me/home failed", error);
    return null;
  }
}

/**
 * `/`: signed in, the connected home (story 11-07, boards Accueil-connecte and -mobile), read with
 * the visitor's cookies and never cached; signed out, the public home, unchanged.
 */
export default async function HomePage() {
  const connected = await connectedHomeOrNull();
  if (!connected) return <PublicHome />;
  return (
    <ClientMessages segment="connectedHome">
      <ConnectedHome home={connected} />
    </ClientMessages>
  );
}
