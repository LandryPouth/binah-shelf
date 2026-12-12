"use client";

import "@binah/ui/globals.css";
import { ErrorState } from "@binah/ui/components/states";
import * as Sentry from "@sentry/nextjs";
import { useEffect, useSyncExternalStore } from "react";
import { GLOBAL_ERROR_COPY, globalErrorLocale, type GlobalErrorLocale } from "@/lib/global-error-copy";

const noSubscription = () => () => {};

/**
 * Last resort: the root layout itself failed, so this page brings its own `<html>` and
 * `<body>`. The error state of the `Etats` board, in the address's language, reported to
 * Sentry (nothing is sent without `NEXT_PUBLIC_SENTRY_DSN`). « Réessayer » reloads the page:
 * the layout that failed is rebuilt from scratch.
 */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  // The address does not change while this page shows; French on the server, the address's
  // language in the browser.
  const locale = useSyncExternalStore<GlobalErrorLocale>(
    noSubscription,
    () => globalErrorLocale(window.location.pathname),
    () => "fr",
  );

  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  const t = GLOBAL_ERROR_COPY[locale];
  return (
    <html lang={locale}>
      <body className="font-sans antialiased">
        <title>{t.title}</title>
        <main className="mx-auto min-h-svh w-full max-w-[1200px] px-5 pt-[60px] desktop:px-12 desktop:pt-[70px]">
          <ErrorState
            level={1}
            label={t.label}
            title={t.title}
            description={t.description}
            retry={{ label: t.retry, onClick: () => window.location.reload() }}
            reference={error.digest ? `${t.reference} ${error.digest}` : undefined}
          />
        </main>
      </body>
    </html>
  );
}
