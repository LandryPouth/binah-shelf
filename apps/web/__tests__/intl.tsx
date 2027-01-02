import { render, type RenderResult } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { CLIENT_NAMESPACES, pickMessages } from "@/lib/client-messages";
import english from "../messages/en.json";
import messages from "../messages/fr.json";

/** Renders with the real French messages, as the app does; `locale` is the page's (`/fr` or `/en`). */
export function renderWithIntl(ui: ReactNode, locale: "fr" | "en" = "fr"): RenderResult {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      {ui}
    </NextIntlClientProvider>,
  );
}

/**
 * Renders with only what the browser gets on that segment's pages (`<ClientMessages>`), in the
 * page's own language; `errors` holds the keys asked and not there.
 */
export function renderWithSegment(ui: ReactNode, segment: keyof typeof CLIENT_NAMESPACES, locale: "fr" | "en" = "fr"): RenderResult & { errors: string[] } {
  const errors: string[] = [];
  const result = render(
    <NextIntlClientProvider locale={locale} messages={pickMessages(locale === "en" ? english : messages, CLIENT_NAMESPACES[segment])} onError={(error) => errors.push(error.message)}>
      {ui}
    </NextIntlClientProvider>,
  );
  return { ...result, errors };
}
