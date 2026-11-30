import type { Metadata, Viewport } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import "@binah/ui/globals.css";
import { Toaster } from "@binah/ui/components/sonner";
import { cn } from "@binah/ui/lib/utils";
import { GlobalOverlays } from "@/components/overlays/global-overlays";
import { ClientMessages } from "@/components/shell/client-messages";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { canRefreshSession, getSessionUser } from "@/lib/session";
import { getSocialProviders } from "@/lib/social-providers";

// The three typefaces of docs/design/tokens.md, exposed as the CSS variables that
// packages/ui maps to `font-sans`, `font-serif` and `font-mono`.
const fontSans = Geist({ subsets: ["latin"], variable: "--font-sans" });
const fontSerif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-serif" });
const fontMono = Geist_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app");
  return { title: t("name"), description: t("tagline") };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [locale, user, providers] = await Promise.all([getLocale(), getSessionUser(), getSocialProviders()]);
  // The 15-minute access cookie is gone but the session may live on: renew it quietly.
  const renew = await canRefreshSession(user);
  return (
    <html lang={locale} className={cn("font-sans antialiased", fontSans.variable, fontSerif.variable, fontMono.variable)}>
      <body>
        <ClientMessages segment="root">
          {children}
          <GlobalOverlays signedIn={user !== null} providers={providers} />
          {renew ? <SessionRefresh /> : null}
        </ClientMessages>
        {/* One toaster for the whole app (packages/ui sonner.tsx). */}
        <Toaster />
      </body>
    </html>
  );
}
