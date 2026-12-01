import { api } from "./api";
import { isSocialProvider, type SocialProvider } from "./social";

/**
 * The configured sign-in services, from `GET /v1/auth/providers`, kept a minute: adding
 * keys needs an API restart anyway. An API that cannot be reached: none, the email form
 * stays.
 */
export async function getSocialProviders(): Promise<SocialProvider[]> {
  try {
    const { data } = await api.GET("/v1/auth/providers", { next: { revalidate: 60 } });
    return (data?.providers ?? []).filter(isSocialProvider);
  } catch {
    return [];
  }
}
