import { toAuthModal } from "@/lib/auth-redirect";

export default async function LoginRedirect({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  return toAuthModal("login", searchParams);
}
