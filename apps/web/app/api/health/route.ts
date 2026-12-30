/** For the uptime monitor (story 13-05): the site answers. No API and no database behind it. */
export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
