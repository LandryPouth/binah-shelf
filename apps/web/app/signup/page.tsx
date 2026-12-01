import { toAuthModal } from "@/lib/auth-redirect";

export default async function SignupRedirect({ searchParams }: { searchParams: Promise<{ next?: string | string[]; social?: string | string[]; social_provider?: string | string[] }> }) {
  return toAuthModal("signup", searchParams);
}
