import { Logo } from "@binah/ui/components/logo";
import { getTranslations } from "next-intl/server";

export default async function HomePage() {
  const t = await getTranslations("app");
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10 desktop:px-8 desktop:py-16">
      <Logo size={38} />
      <h1 className="mt-10 font-serif text-4xl leading-tight text-ink desktop:text-5xl">{t("name")}</h1>
      <p className="mt-2 text-muted">{t("tagline")}</p>
    </main>
  );
}
