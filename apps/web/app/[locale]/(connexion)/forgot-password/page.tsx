import type { Metadata } from "next";
import { NOINDEX_METADATA } from "@/lib/seo";
import { ForgotPasswordForm } from "@/components/account/forgot-password-form";

export const metadata: Metadata = NOINDEX_METADATA;

/** « Mot de passe oublié ? » of the sign-in form (story 02-04). */
export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
