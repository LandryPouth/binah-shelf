import type { BookCondition } from "@binah/openapi-client";
import { EmptyState } from "@binah/ui/components/states";
import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { ListingForm } from "@/components/seller/listing-form";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { getListingShop, getPhotosAvailable } from "@/lib/seller-listings-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("listingForm");
  return { title: t("title") };
}

/** The conditions « Mettre en vente » may carry (story 11-05). */
const CONDITIONS: readonly BookCondition[] = ["NEW", "LIKE_NEW", "VERY_GOOD", "GOOD", "ACCEPTABLE"];

/**
 * « Mettre en vente » of a request (story 11-05): `?title=&author=&price=&condition=` prefill the
 * form, each value only when it is one the form takes; nothing else is read. The photo stays required.
 */
function prefillOf(params: Record<string, string | string[] | undefined>) {
  const one = (key: string) => {
    const value = params[key];
    return typeof value === "string" ? value.trim().slice(0, 200) : "";
  };
  const title = one("title");
  if (!title) return undefined;
  const condition = one("condition");
  const price = one("price");
  return {
    book: { title, author: one("author") },
    copy: {
      ...((CONDITIONS as readonly string[]).includes(condition) && { condition: condition as BookCondition }),
      ...(/^\d{1,6}$/.test(price) && { price }),
    },
  };
}

/**
 * `/seller/books/new` (story 04-02): « Ajouter un livre », for a seller of an approved shop only,
 * read from `@Roles('SELLER')` with the visitor's cookies. A shop not approved (none yet, or
 * under review) → the state that leads to its application.
 * Story 11-05: « Mettre en vente » opens it prefilled (`prefillOf`).
 */
export default async function NewBookPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const prefill = prefillOf(await searchParams);
  const api = await visitorApi();
  const mine = await getListingShop(api);
  if (mine.kind === "signedOut") return <SessionRefresh next={routes.sellerBookNew} />;
  // An admin, or a reader: the layout shows « réservé » or the seller space without a shop.
  const t = await getTranslations("listingForm");
  if (mine.kind === "forbidden" || mine.kind === "notApproved")
    return (
      <EmptyState
        linkAs={Link}
        level={1}
        label={t("notApproved.label")}
        title={t("notApproved.title")}
        description={t("notApproved.description")}
        actions={[{ href: routes.sellOnboarding, label: t("notApproved.action"), variant: "ink" }]}
      />
    );
  // Story 04-03: without Cloudinary on the API, the photo section says photos are unavailable.
  const photosAvailable = await getPhotosAvailable(api);
  return (
    <ClientMessages segment="listingForm">
      <ListingForm shopName={mine.shop.name} photosAvailable={photosAvailable} prefill={prefill} />
    </ClientMessages>
  );
}
