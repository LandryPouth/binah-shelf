import { notFound } from "next/navigation";

/**
 * A bookshop's page arrives with epic 03 (its data and its slug). Until then every
 * `/stores/<slug>` is a real 404, not a page that answers 200 for any address.
 */
export default function StorePage(): never {
  notFound();
}
