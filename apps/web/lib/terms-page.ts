import { getSessionUser } from "./session";

/**
 * Whether a seller or guichet page leaves the screen to the acceptance step (story 13-03, review
 * round 2). Each page asks for itself: a soft navigation reads neither the root layout, where the
 * step comes from, nor the space's layout again, while the API refuses the page's own reads. True
 * only for an account the space lets in: anyone else gets what they got before, and never learns
 * that a guichet page exists.
 */
export async function awaitsTerms(space: "seller" | "admin"): Promise<boolean> {
  const user = await getSessionUser();
  if (user?.termsAccepted !== false) return false;
  // As `@Roles` on the API: an ADMIN whose address is not confirmed holds no role power (story 02-04).
  if (user.role === "ADMIN") return user.emailVerified;
  return space === "seller" && user.role === "SELLER";
}
