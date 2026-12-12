import type { Metadata } from "next";
import { NOINDEX_METADATA } from "@/lib/seo";
import { ResetPasswordForm } from "@/components/account/reset-password-form";

/** The link carries a token: never indexed, never sent on as a Referer. */
export const metadata: Metadata = { ...NOINDEX_METADATA, referrer: "no-referrer" };

/** The link of the « mot de passe oublié » email: `/reset-password?token=…`. */
export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return <ResetPasswordForm token={typeof token === "string" ? token : ""} />;
}
