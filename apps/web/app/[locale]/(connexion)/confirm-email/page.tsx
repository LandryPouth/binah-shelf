import type { Metadata } from "next";
import { ConfirmEmail } from "@/components/account/confirm-email";

/** The link carries a token: never indexed, never sent on as a Referer. */
export const metadata: Metadata = { robots: { index: false }, referrer: "no-referrer" };

/** The link of the confirmation email: `/confirm-email?token=…`. */
export default async function ConfirmEmailPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return <ConfirmEmail token={typeof token === "string" ? token : ""} />;
}
