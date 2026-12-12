import type { Metadata } from "next";
import { NOINDEX_METADATA } from "@/lib/seo";
import { CompleteEmail } from "@/components/account/complete-email";
import { isSocialProvider } from "@/lib/social";

/** The link carries a token: never indexed, never sent on as a Referer. */
export const metadata: Metadata = { ...NOINDEX_METADATA, referrer: "no-referrer" };

/**
 * A Google or Facebook sign-in without an address Binah can trust (story 02-05):
 * `/complete-email?provider=facebook` asks for one, the emailed link comes back as
 * `/complete-email?token=…`.
 */
export default async function CompleteEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[]; provider?: string | string[] }>;
}) {
  const { token, provider } = await searchParams;
  return (
    <CompleteEmail
      token={typeof token === "string" ? token : ""}
      provider={isSocialProvider(provider) ? provider : null}
    />
  );
}
