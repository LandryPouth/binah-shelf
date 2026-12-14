"use client";

import NextLink from "next/link";
import { usePathname as useNextPathname, useRouter as useNextRouter } from "next/navigation";
import { useTopLoader } from "nextjs-toploader";
import { type ComponentProps, createContext, type ReactNode, useContext, useMemo, useRef } from "react";
import { type Locale, localeOfPath, withLocale, withoutLocale } from "@/lib/locale";

/**
 * Links and navigation that keep the page's language (story 12-01). The language is the
 * URL's prefix, given by the `[locale]` layout (`UrlLocaleProvider`): a link to `/search` on an
 * English page goes to `/en/search`. A path that already carries a prefix (a `next` from
 * `lib/session.ts`) is left as it is, and so is everything outside a `[locale]` page (no
 * provider), so `routes` of `lib/navigation.ts` stay the one list of paths.
 */
const UrlLocale = createContext<Locale | undefined>(undefined);

/** Set once by `app/[locale]/layout.tsx`: the language of every link below. */
export function UrlLocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <UrlLocale.Provider value={locale}>{children}</UrlLocale.Provider>;
}

/** `href` in `locale`: a path of this site without a prefix gets one; anything else stays. */
export function localizeHref(href: string, locale: Locale | undefined): string {
  return locale && href.startsWith("/") && !href.startsWith("//") && !localeOfPath(href) ? withLocale(href, locale) : href;
}

function useLocalize(): (href: string) => string {
  const locale = useContext(UrlLocale);
  return useMemo(() => (href: string) => localizeHref(href, locale), [locale]);
}

/** `next/link`, its `href` in the page's language. */
export function Link({ href, ...props }: ComponentProps<typeof NextLink>) {
  const localize = useLocalize();
  return <NextLink href={typeof href === "string" ? localize(href) : href} {...props} />;
}

/**
 * `next/navigation`'s router: `push`, `replace` and `prefetch` go to the page's language, and
 * `push` and `replace` light the top loading bar first (story 16-02): the app's one router, the
 * raw one is refused by lint outside this file (`.oxlintrc.json`). The bar completes when the
 * new page renders (the library watches the URL).
 */
export function useRouter(): ReturnType<typeof useNextRouter> {
  const router = useNextRouter();
  const localize = useLocalize();
  // The library hands a new object each render: the first one is kept, so the router stays stable.
  const loader = useRef(useTopLoader()).current;
  return useMemo(
    () => ({
      ...router,
      // Only the arguments given are passed on: `push(href)` stays a one-argument call.
      push: (href, ...rest) => {
        loader.start();
        router.push(localize(href), ...rest);
      },
      replace: (href, ...rest) => {
        loader.start();
        router.replace(localize(href), ...rest);
      },
      prefetch: (href, ...rest) => router.prefetch(localize(href), ...rest),
    }),
    [router, localize, loader],
  );
}

/** The current path without its language prefix (`/en/search` → `/search`): what `routes` name. */
export function usePathname(): string {
  const pathname = useNextPathname();
  return pathname ? withoutLocale(pathname) : pathname;
}
