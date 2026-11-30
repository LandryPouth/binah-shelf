"use client";

import { Suspense } from "react";
import { AuthModal } from "@/components/auth/auth-modal";
import type { SocialProvider } from "@/lib/social";

/**
 * Every global overlay, mounted once in the root layout and opened by the address
 * (`lib/overlays.ts`). Suspense: they read the search parameters.
 */
export function GlobalOverlays({ signedIn, providers }: { signedIn: boolean; providers: SocialProvider[] }) {
  return (
    <Suspense fallback={null}>
      <AuthModal signedIn={signedIn} providers={providers} />
    </Suspense>
  );
}
