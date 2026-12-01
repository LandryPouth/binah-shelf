import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { cache } from "react";
import { cityNames, getStore } from "@/lib/shops";

/** Once per request: the metadata and the page both ask. */
const storeOf = cache((slug: string) => getStore(slug));

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const store = await storeOf((await params).slug);
  return store ? { title: store.name } : {};
}

/**
 * A bookshop's page, bare (story 03-01): its name and place. Only an approved shop answers;
 * any other address is a real 404. Story 03-05 brings board Boutique and its copies.
 */
export default async function StorePage({ params }: Props) {
  const store = await storeOf((await params).slug);
  if (!store) notFound();
  const t = await getTranslations("stores");
  const cityName = await cityNames();
  return (
    <section aria-labelledby="store-title" className="flex flex-col gap-3">
      <p className="text-[11.5px] font-semibold tracking-[0.12em] text-muted uppercase">{t("label")}</p>
      <h1 id="store-title" className="font-serif text-4xl leading-none font-normal break-words text-ink desktop:text-[64px]">
        {store.name}
      </h1>
      <p className="text-[15px] text-ink-2">{t("place", { district: store.district, city: cityName(store.city) })}</p>
    </section>
  );
}
