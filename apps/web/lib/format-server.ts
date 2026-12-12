import { getLocale } from "next-intl/server";
import { type Format, formatFor } from "./format";

/** The page's formats (`lib/format.ts`), in an async server component, `generateMetadata` or a route. */
export async function getFormat(): Promise<Format> {
  return formatFor(await getLocale());
}
