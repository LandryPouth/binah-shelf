import { notFound } from "next/navigation";
import { ClientMessages } from "@/components/shell/client-messages";
import { NOINDEX_METADATA } from "@/lib/seo";
import { DevWhatsAppOutbox } from "./outbox";

/** Never indexed. */
export const metadata = NOINDEX_METADATA;

/**
 * Development-only page (story 11-02): the simulated WhatsApp outbox, where a status or a reply is
 * played as Meta would send it. A production build has no such route (`page.dev.tsx`), and the
 * API refuses its calls there too.
 */
export default function DevWhatsAppPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <ClientMessages segment="devWhatsapp">
      <DevWhatsAppOutbox />
    </ClientMessages>
  );
}
