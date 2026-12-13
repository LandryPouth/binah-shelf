"use client";

import { type AbstractIntlMessages, NextIntlClientProvider } from "next-intl";
import { fallbackFor, onMessageError } from "@/i18n/missing-message";

/**
 * The browser's next-intl provider, with the same handling of a missing message as the server
 * (story 12-07, `i18n/missing-message.ts`): logged, its key shown in development only. Functions
 * cannot cross from a server component to a client one, so they are defined here, in client code.
 * The browser has only the segment's messages, not the French catalogue: in production a missing
 * message shows nothing rather than a key.
 */
export function ClientIntlProvider({
  locale,
  messages,
  children,
}: {
  locale: string;
  messages: AbstractIntlMessages;
  children: React.ReactNode;
}) {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={messages}
      onError={onMessageError}
      getMessageFallback={fallbackFor(process.env.NODE_ENV, () => undefined)}
    >
      {children}
    </NextIntlClientProvider>
  );
}
