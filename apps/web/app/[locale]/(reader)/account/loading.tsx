import { Skeleton } from "@binah/ui/components/skeleton";
import { getTranslations } from "next-intl/server";

/**
 * While `/account` reads the account and its devices: the header and the rows, drawn as
 * placeholders at both widths, so the page keeps its shape (story 02-06).
 */
export default async function AccountLoading() {
  const t = await getTranslations("myAccount");
  return (
    <output data-slot="account-loading" className="block pb-6">
      <span className="sr-only">{t("loading")}</span>
      <div aria-hidden="true">
        <div className="flex items-center gap-3.5 pt-4 pb-4.5 desktop:gap-5.5 desktop:pt-2 desktop:pb-0">
          <Skeleton className="size-14.5 shrink-0 rounded-full desktop:size-18 wide:size-24" />
          <div className="flex-1">
            <Skeleton className="h-9 w-3/5 max-w-100 desktop:h-14" />
            <Skeleton className="mt-2 h-4 w-4/5 max-w-120" />
          </div>
        </div>
        <div className="pt-7.5 wide:grid wide:grid-cols-[220px_minmax(0,1fr)] wide:gap-14">
          <div className="hidden flex-col gap-3 wide:flex">
            {Array.from({ length: 5 }, (_, index) => (
              <Skeleton key={index} className="h-5 w-32" />
            ))}
          </div>
          <div>
            {Array.from({ length: 3 }, (_, group) => (
              <div key={group} className="mb-10 border-t-2 border-line pt-4.5">
                <Skeleton className="h-7 w-48" />
                {Array.from({ length: 3 }, (_, row) => (
                  <div key={row} className="flex min-h-15 items-center gap-3 border-b border-line py-3">
                    <div className="flex-1">
                      <Skeleton className="h-3.5 w-24" />
                      <Skeleton className="mt-2 h-4 w-48 max-w-full" />
                    </div>
                    <Skeleton className="h-5 w-16" />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </output>
  );
}
