import { SHOP_RULES } from "@binah/shared";
import { EmptyState } from "@binah/ui/components/states";
import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { TermsPending } from "@/components/legal/terms-pending";
import { OnboardingFlow } from "@/components/onboarding/onboarding-flow";
import { RefusedState } from "@/components/onboarding/refused-state";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { getMyVerifiedPhone } from "@/lib/phone-verification-server";
import { requireSession } from "@/lib/session";
import { cityNames, getMyApplication } from "@/lib/shops";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("onboarding");
  return { title: t("title") };
}

type Props = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

/**
 * `/sell/onboarding` (stories 03-01, 03-03), from the reader's own application: none yet or a
 * draft → the steps; sent → « en cours de vérification »; a change asked → the team's note and
 * « Modifier ma demande » (`?edit=1`, the steps again); refused → the reason, « Modifier ma
 * demande » (story 03-04: a draft again, the history kept) and « Nous contacter »; approved →
 * the way to `/seller`. Each status fills the screen (board Etats).
 * The layout's guard does not re-run on a soft navigation: the page checks the session too.
 */
export default async function ShopOnboardingPage({ searchParams }: Props = {}) {
  const access = await requireSession(routes.sellOnboarding);
  if (!access.user) return <SessionRefresh next={access.next} />;
  if (access.user.termsAccepted === false) return <TermsPending />;
  const client = await visitorApi();
  const mine = await getMyApplication(client);
  if (mine.kind === "signedOut") return <SessionRefresh next={routes.sellOnboarding} />;

  const t = await getTranslations("onboarding");
  const application = mine.kind === "application" ? mine.application : null;
  const editing = (await searchParams)?.edit === "1";

  switch (application?.status) {
    case "PENDING":
      return <EmptyState level={1} label={t("pending.label")} title={t("pending.title")} description={t("pending.description")} />;
    case "APPROVED":
      return (
        <EmptyState
          level={1}
          linkAs={Link}
          label={t("approved.label")}
          title={t("approved.title")}
          description={t("approved.description", { name: application.name })}
          actions={[{ href: routes.seller, label: t("approved.action"), variant: "ink" }]}
        />
      );
    case "SUSPENDED":
      // Story 10-03: the steps are not for a suspended shop; « Ma boutique » says why.
      return (
        <EmptyState
          level={1}
          linkAs={Link}
          label={t("suspended.label")}
          title={t("suspended.title")}
          description={t("suspended.description", { name: application.name })}
          actions={[{ href: routes.seller, label: t("suspended.action"), variant: "ink" }]}
        />
      );
    case "REFUSED":
      return (
        <ClientMessages segment="onboarding">
          <RefusedState reason={application.reviewNote} />
        </ClientMessages>
      );
    case "CHANGES_REQUESTED":
      if (!editing)
        return (
          <EmptyState
            level={1}
            linkAs={Link}
            label={t("changes.label")}
            title={t("changes.title")}
            description={application.reviewNote ?? undefined}
            actions={[{ href: `${routes.sellOnboarding}?edit=1`, label: t("changes.action"), variant: "ink" }]}
          />
        );
      break;
    default:
      break;
  }

  const cityName = await cityNames();
  const verifiedPhone = await getMyVerifiedPhone(client);
  return (
    <ClientMessages segment="onboarding">
      <OnboardingFlow
        accountName={access.user.name}
        application={application}
        cities={SHOP_RULES.cities.map((value) => ({ value, label: cityName(value) }))}
        emailConfirmed={access.user.emailVerified}
        verifiedPhone={verifiedPhone}
      />
    </ClientMessages>
  );
}
