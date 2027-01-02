import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { TermsPending } from "@/components/legal/terms-pending";
import { ReliabilityError } from "@/components/reputation/reliability-error";
import { ReliabilityView } from "@/components/reputation/reliability-view";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { getMyReliability } from "@/lib/reliability";
import { requireSession } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reliability");
  return { title: t("title") };
}

/**
 * `/account/reliability`, « Ma fiabilité » (story 18-01). The account layout's guard does not re-run
 * on a soft navigation: the page checks the session itself, and reads only `/v1/me/reliability` with
 * the visitor's cookies, never anyone else's facts.
 */
export default async function ReliabilityPage() {
  const access = await requireSession(routes.reliability);
  if (!access.user) return <SessionRefresh next={access.next} />;
  if (access.user.termsAccepted === false) return <TermsPending />;
  const read = await getMyReliability(await visitorApi());
  if (read.kind === "signedOut") return <SessionRefresh next={routes.reliability} />;
  if (read.kind === "ready") return <ReliabilityView reliability={read.reliability} side="reader" />;
  const t = await getTranslations("reliability");
  const states = await getTranslations("states.error");
  return <ReliabilityError title={t("error")} retry={states("retry")} />;
}
