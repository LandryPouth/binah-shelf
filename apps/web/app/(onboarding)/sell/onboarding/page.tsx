import { EmptyState } from "@binah/ui/components/states";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { ShopApplicationForm } from "@/components/onboarding/shop-application-form";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { getMyVerifiedPhone } from "@/lib/phone-verification-server";
import { routes } from "@/lib/navigation";
import { requireSession } from "@/lib/session";
import { cityNames, getMyApplication } from "@/lib/shops";
import { SHOP_RULES } from "@binah/shared";

/**
 * `/sell/onboarding` (story 03-01), three states from the reader's own application: none
 * yet → the form; approved → the way to `/seller`; otherwise → « en cours de vérification ».
 * The layout's guard does not re-run on a soft navigation: the page checks the session too.
 */
export default async function ShopOnboardingPage() {
  const access = await requireSession(routes.sellOnboarding);
  if (!access.user) return <SessionRefresh next={access.next} />;
  const client = await visitorApi();
  const mine = await getMyApplication(client);
  if (mine.kind === "signedOut") return <SessionRefresh next={routes.sellOnboarding} />;

  const t = await getTranslations("onboarding");
  const cityName = await cityNames();

  if (mine.kind === "application") {
    const { application } = mine;
    if (application.status === "APPROVED")
      return (
        <EmptyState
          level={1}
          linkAs={Link}
          label={t("approved.label")}
          title={t("approved.title", { name: application.name })}
          description={t("approved.description")}
          actions={[{ href: routes.seller, label: t("approved.action"), variant: "ink" }]}
        />
      );
    return (
      <EmptyState
        level={1}
        linkAs={Link}
        label={t("pending.label")}
        title={t("pending.title")}
        description={t("pending.description", {
          name: application.name,
          district: application.district,
          city: cityName(application.city),
        })}
      />
    );
  }

  const verifiedPhone = await getMyVerifiedPhone(client);
  return (
    <section aria-labelledby="onboarding-title" className="flex flex-col gap-6">
      <div className="flex max-w-[560px] flex-col gap-3">
        <h1 id="onboarding-title" className="font-serif text-4xl leading-none font-normal text-ink desktop:text-[56px]">
          {t("title")}
        </h1>
        <p className="text-[15px] text-ink-2">{t("lead")}</p>
      </div>
      <ClientMessages segment="onboarding">
        <ShopApplicationForm
          cities={SHOP_RULES.cities.map((value) => ({ value, label: cityName(value) }))}
          emailConfirmed={access.user.emailVerified}
          verifiedPhone={verifiedPhone}
        />
      </ClientMessages>
    </section>
  );
}
