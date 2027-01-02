"use client";

import { ErrorState } from "@binah/ui/components/states";
import { useTransition } from "react";
import { useRouter } from "@/i18n/navigation";

/** The facts could not be read: said, with « Réessayer » which reads the page again. */
export function ReliabilityError({ title, retry }: { title: string; retry: string }) {
  const router = useRouter();
  const [, start] = useTransition();
  return <ErrorState level={1} title={title} retry={{ label: retry, onClick: () => start(() => router.refresh()) }} />;
}
