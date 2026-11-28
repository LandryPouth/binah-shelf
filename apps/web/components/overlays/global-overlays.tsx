"use client";

import { Suspense } from "react";
import { AuthModal } from "@/components/auth/auth-modal";

/**
 * Every global overlay, mounted once in the root layout and opened by the address
 * (`lib/overlays.ts`). Suspense: they read the search parameters.
 */
export function GlobalOverlays({ signedIn }: { signedIn: boolean }) {
  return (
    <Suspense fallback={null}>
      <AuthModal signedIn={signedIn} />
    </Suspense>
  );
}
