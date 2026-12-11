import { notFound } from "next/navigation";
import { DesignGallery } from "./gallery";

/**
 * Development-only gallery of the shared components and of every overlay state of the
 * mockup's page « 1b · Mobile — drawers & modales ». A production build answers 404.
 */
export default function DesignPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <DesignGallery />;
}
