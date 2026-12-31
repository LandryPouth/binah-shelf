"use client";

import { useEffect } from "react";
import { useRouter } from "@/i18n/navigation";

/**
 * What a private page renders for an account that has not accepted the terms (story 13-03): the
 * page reads nothing (the API would refuse), the acceptance step is all there is. The step comes
 * from the root layout, which a soft navigation does not read again: asking for it here shows the
 * step when the version rose while this tab was open.
 */
export function TermsPending() {
  const router = useRouter();
  useEffect(() => {
    router.refresh();
  }, [router]);
  return <div className="min-h-svh" />;
}
