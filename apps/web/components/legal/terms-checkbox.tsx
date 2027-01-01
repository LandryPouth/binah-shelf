"use client";

import { Checkbox } from "@binah/ui/components/checkbox";
import { Label } from "@binah/ui/components/label";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/navigation";

const linkClass = "text-ink underline underline-offset-2 hover:text-accent-strong";

/**
 * « J’accepte les conditions d’utilisation et la politique de confidentialité » (story 13-03), the
 * one box of the sign-up form and of the acceptance step. Both texts open in a new tab, so nothing
 * typed or ticked is lost. `error`: why it is refused, said under the box and tied to it.
 */
export function TermsCheckbox({
  id,
  checked,
  onCheckedChange,
  error,
}: {
  id: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  error?: string;
}) {
  const t = useTranslations("terms");
  const link = (href: string) => (chunks: React.ReactNode) => (
    <Link href={href} target="_blank" rel="noopener" className={linkClass}>
      {chunks}
    </Link>
  );
  return (
    <div>
      <div className="flex items-start gap-3">
        <Checkbox
          id={id}
          checked={checked}
          onCheckedChange={(state) => onCheckedChange(state === true)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="mt-0.5 size-6 after:-inset-2.5"
        />
        <Label htmlFor={id} className="block text-[14px] leading-relaxed font-normal text-ink-2 select-text">
          {t.rich("accept", { terms: link(routes.legalTerms), privacy: link(routes.legalPrivacy) })}
        </Label>
      </div>
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 pl-8 text-[13px] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
