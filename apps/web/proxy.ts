import { type NextRequest, NextResponse } from "next/server";
import { edgeHeaders, PATH_HEADER } from "@/lib/edge";

/**
 * Every browser call to the API names the visitor (`lib/edge.ts`) before the rewrite
 * forwards it. A private page learns its own address (`x-binah-path`), so its guard can
 * send a signed-out visitor to `/login?next=<that page>` (`lib/session.ts`).
 */
export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.next({ request: { headers: edgeHeaders(request.headers) } });
  }
  const headers = new Headers(request.headers);
  headers.set(PATH_HEADER, request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/api/v1/:path*", "/account/:path*", "/shelf/:path*", "/cart/:path*", "/checkout/:path*", "/orders/:path*", "/sell/onboarding/:path*", "/seller/:path*", "/admin/:path*"] };
