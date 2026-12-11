import { visitorApi } from "@/lib/api";

/**
 * `GET /v1/cart/count` for the signed-in layouts' first paint (story 07-02), with the visitor's
 * cookies. A failure never breaks the page: the bag then shows no count (`null`) until the
 * next server read (a navigation that renders the layout again), never a guess: a cart answer
 * alone does not bring it back, as `null` is also what a signed-out visitor gets.
 */
export async function readCartCount(): Promise<number | null> {
  try {
    const { data } = await (await visitorApi()).GET("/v1/cart/count", { cache: "no-store" });
    return data?.count ?? null;
  } catch {
    return null;
  }
}
