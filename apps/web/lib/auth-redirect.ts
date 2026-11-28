import { redirect } from "next/navigation";
import type { ModalName } from "./overlays";
import { safeNext } from "./safe-next";
import { getSessionUser } from "./session";

/**
 * `/login` and `/signup` are not pages: signing in happens in a modal over the site.
 * An old link, or a private page sending a visitor to sign in, lands on the home page
 * with the modal open and `next` kept. Already signed in: straight to `next`.
 */
export async function toAuthModal(modal: ModalName, searchParams: Promise<{ next?: string | string[] }>): Promise<never> {
  const next = safeNext((await searchParams).next);
  if (await getSessionUser()) redirect(next);
  const params = new URLSearchParams({ modal });
  if (next !== "/") params.set("next", next);
  redirect(`/?${params.toString()}`);
}
