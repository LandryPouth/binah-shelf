import { toAuthModal } from "@/lib/auth-redirect";

export default async function SignupRedirect({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  return toAuthModal("signup", searchParams);
}
