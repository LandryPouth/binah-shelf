import type { Metadata, Viewport } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import "@binah/ui/globals.css";
import { Toaster } from "@binah/ui/components/sonner";
import { cn } from "@binah/ui/lib/utils";
import { GlobalOverlays } from "@/components/overlays/global-overlays";
import { ClientMessages } from "@/components/shell/client-messages";
import { LocaleSync } from "@/components/shell/locale-sync";
import { UrlLocaleProvider } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { canRefreshSession, getSessionUser } from "@/lib/session";
import { getSocialProviders } from "@/lib/social-providers";

// The three typefaces of docs/design/tokens.md, exposed as the CSS variables that
// packages/ui maps to `font-sans`, `font-serif` and `font-mono`.
const fontSans = Geist({ subsets: ["latin"], variable: "--font-sans" });
const fontSerif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-serif" });
const fontMono = Geist_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });

type Params = { params: Promise<{ locale: string }> };

/** The page's language for link previews (story 12-01). */
const OPEN_GRAPH_LOCALE = { fr: "fr_FR", en: "en_GB" } as const;

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "app" });
  return { title: t("name"), description: t("tagline"), openGraph: { locale: OPEN_GRAPH_LOCALE[locale] } };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

/**
 * The root layout lives in the `[locale]` segment (story 12-01): `<html lang>` is the page's
 * language, `/fr/…` or `/en/…`; any other first segment is not a page.
 */
export default async function RootLayout({ children, params }: { children: React.ReactNode } & Params) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [user, providers] = await Promise.all([getSessionUser(), getSocialProviders()]);
  // The 15-minute access cookie is gone but the session may live on: renew it quietly.
  const renew = await canRefreshSession(user);
  return (
    <html lang={locale} className={cn("font-sans antialiased", fontSans.variable, fontSerif.variable, fontMono.variable)}>
      <body>
        <UrlLocaleProvider locale={locale}>
        <ClientMessages segment="root">
          {children}
          <GlobalOverlays signedIn={user !== null} providers={providers} />
          {renew ? <SessionRefresh /> : null}
          {user ? <LocaleSync userId={user.id} accountLocale={user.locale ?? null} pageLocale={locale} /> : null}
        </ClientMessages>
        </UrlLocaleProvider>
        {/* One toaster for the whole app (packages/ui sonner.tsx). */}
        <Toaster />
      </body>
    </html>
  );
}
