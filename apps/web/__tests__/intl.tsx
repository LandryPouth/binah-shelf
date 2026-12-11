import { render, type RenderResult } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import messages from "../messages/fr.json";

/** Renders with the real French messages, as the app does; `locale` is the page's (`/fr` or `/en`). */
export function renderWithIntl(ui: ReactNode, locale: "fr" | "en" = "fr"): RenderResult {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      {ui}
    </NextIntlClientProvider>,
  );
}
