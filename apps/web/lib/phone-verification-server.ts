import type { ApiClient } from "@binah/openapi-client";

export type MyVerifiedPhone = { phone: string; phoneMasked: string } | null;

/**
 * The number the visitor's account verified by WhatsApp code within 30 days (story 03-02), read
 * on the server with the visitor's own client, so a reload of `/sell/onboarding` shows it
 * verified without spending a code. Null when none, or when the session is gone (the page's
 * own checks handle that).
 */
export async function getMyVerifiedPhone(client: ApiClient): Promise<MyVerifiedPhone> {
  const { data, response } = await client.GET("/v1/phone-verifications", { cache: "no-store" });
  if (response.status === 401) return null;
  if (!data) throw new Error(`GET /v1/phone-verifications failed with status ${response.status}`);
  return data.verified && { phone: data.verified.phone, phoneMasked: data.verified.phoneMasked };
}
