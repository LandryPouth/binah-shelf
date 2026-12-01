"use client";

import { Button } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { PROVIDER_LABELS, type SocialProvider, socialHref } from "@/lib/social";

/**
 * « Google » / « Facebook » above « ou avec votre email » (Connexion boards): only the
 * services the API has keys for; none, and nothing is drawn, not even the separator. A
 * plain link: the API sends the reader on to the provider. The tapped one says « Un
 * instant… » while the redirects run (seconds on a slow network), until the page comes
 * back from the cache (Back from the provider).
 */
export function SocialButtons({ providers, next }: { providers: SocialProvider[]; next: string | null }) {
  const t = useTranslations("auth");
  const [leaving, setLeaving] = useState<SocialProvider | null>(null);

  useEffect(() => {
    const reset = () => setLeaving(null);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  if (providers.length === 0) return null;
  return (
    <div data-slot="social-sign-in">
      <div className={cn("grid gap-2.5", providers.length > 1 && "grid-cols-2")}>
        {providers.map((provider) => {
          const busy = leaving === provider;
          return (
            <Button
              key={provider}
              asChild
              variant="ghost"
              className={cn(
                "h-12 gap-2 rounded-button bg-transparent text-[15px] text-ink shadow-line-strong hover:bg-surface",
                busy && "pointer-events-none text-muted",
              )}
            >
              <a
                href={socialHref(provider, next)}
                aria-label={t("social.continueWith", { provider: PROVIDER_LABELS[provider] })}
                aria-busy={busy || undefined}
                onClick={(event) => {
                  // A second tap while leaving sends nothing more.
                  if (leaving) event.preventDefault();
                  // A new tab or window (modifier key, middle button): this page stays, ready.
                  else if (!(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)) setLeaving(provider);
                }}
              >
                {/* A third-party mark in its own colours: a file, not a token. */}
                <Image src={`/providers/${provider}.svg`} alt="" width={18} height={18} unoptimized className={cn(busy && "opacity-50")} />
                {busy ? t("pending") : PROVIDER_LABELS[provider]}
              </a>
            </Button>
          );
        })}
      </div>
      <p className="mt-[18px] mb-1 flex items-center gap-3 text-[12.5px] text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
        {t("social.or")}
      </p>
    </div>
  );
}
