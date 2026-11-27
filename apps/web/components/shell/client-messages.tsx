import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { CLIENT_NAMESPACES, pickMessages } from "@/lib/client-messages";

/** Sends the browser only the message groups the segment's client components read. */
export async function ClientMessages({
  segment,
  children,
}: {
  segment: keyof typeof CLIENT_NAMESPACES;
  children: React.ReactNode;
}) {
  const messages = pickMessages(await getMessages(), CLIENT_NAMESPACES[segment]);
  return <NextIntlClientProvider messages={messages}>{children}</NextIntlClientProvider>;
}
