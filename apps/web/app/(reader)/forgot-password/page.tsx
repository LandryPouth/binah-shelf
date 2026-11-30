import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/account/forgot-password-form";

export const metadata: Metadata = { robots: { index: false } };

/** « Mot de passe oublié ? » of the sign-in form (story 02-04). */
export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
