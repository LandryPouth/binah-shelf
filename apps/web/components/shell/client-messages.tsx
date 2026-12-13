import { getLocale, getMessages } from "next-intl/server";
import { CLIENT_NAMESPACES, pickMessages } from "@/lib/client-messages";
import { ClientIntlProvider } from "./client-intl-provider";

/** Sends the browser only the message groups the segment's client components read. */
export async function ClientMessages({
  segment,
  children,
}: {
  segment: keyof typeof CLIENT_NAMESPACES;
  children: React.ReactNode;
}) {
  const messages = pickMessages(await getMessages(), CLIENT_NAMESPACES[segment]);
  return (
    <ClientIntlProvider locale={await getLocale()} messages={messages}>
      {children}
    </ClientIntlProvider>
  );
}
