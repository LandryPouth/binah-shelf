import { notFound } from "next/navigation";

/** Any unknown path under `/fr` or `/en` (story 12-01): the `[locale]` 404 page, in its language. */
export default function UnknownPage() {
  notFound();
}
