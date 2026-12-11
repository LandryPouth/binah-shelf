import { toAuthModal } from "@/lib/auth-redirect";

export default async function SignupRedirect({
  searchParams,
  params,
}: {
  searchParams: Promise<{ next?: string | string[]; social?: string | string[]; social_provider?: string | string[] }>;
  params: Promise<{ locale: string }>;
}) {
  return toAuthModal("signup", searchParams, (await params).locale);
}
