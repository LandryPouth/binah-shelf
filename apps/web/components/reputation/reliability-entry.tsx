import type { ReliabilityView } from "@binah/openapi-client";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { getShopReliability } from "@/lib/reliability";

/** « Fiabilité de la boutique : Fiable. Voir le détail », one line of « Ma vitrine » (story 18-01). */
export function ReliabilityLineView({ level }: { level: ReliabilityView["level"] }) {
  const t = useTranslations("reliability");
  return (
    <p data-slot="reliability-line" className="mt-4 text-[14.5px] text-ink-2">
      {t.rich("sellerLine", {
        level: t(`levels.${level}`),
        link: (chunks) => (
          <Link href={routes.sellerReliability} className={cn("inline-flex min-h-11 items-center rounded-sm font-medium text-accent-strong underline underline-offset-4 hover:text-accent-deep", focusRing)}>
            {chunks}
          </Link>
        ),
      })}
    </p>
  );
}

/** Read with the visitor's cookies (`@Roles('SELLER')`, RULES.md); nothing when it cannot be read. */
export async function ReliabilityLine() {
  const read = await getShopReliability(await visitorApi());
  return read.kind === "ready" ? <ReliabilityLineView level={read.reliability.level} /> : null;
}
