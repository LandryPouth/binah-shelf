/**
 * Structured data for a `<script type="application/ld+json">` (story 14-06).
 * `JSON.stringify` alone leaves `<` as it is: a title or a shop's words containing `</script>`
 * would close the tag and inject HTML. `<`, `>` and `&` become JSON unicode escapes (backslash-u plus four hex digits), which every JSON
 * reader reads back the same.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

/** A JSON-LD block rendered on the server, always through `serializeJsonLd`. */
export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
