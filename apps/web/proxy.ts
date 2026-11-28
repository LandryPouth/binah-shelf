import { type NextRequest, NextResponse } from "next/server";
import { edgeHeaders } from "@/lib/edge";

/** Every browser call to the API names the visitor (`lib/edge.ts`) before the rewrite forwards it. */
export function proxy(request: NextRequest) {
  return NextResponse.next({ request: { headers: edgeHeaders(request.headers) } });
}

export const config = { matcher: "/api/v1/:path*" };
