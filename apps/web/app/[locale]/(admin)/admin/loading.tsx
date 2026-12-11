import { Skeleton } from "@binah/ui/components/skeleton";
import { getTranslations } from "next-intl/server";

/**
 * While the guichet reads its queue (story 03-04): the date, the morning sentence, the chips and
 * three rows, drawn as placeholders at both widths, so the page keeps its shape.
 */
export default async function AdminLoading() {
  const t = await getTranslations("adminDesk.detail");
  return (
    <output data-slot="desk-loading" className="block">
      <span className="sr-only">{t("loading")}</span>
      <div aria-hidden="true">
        <Skeleton className="h-3.5 w-48" />
        <Skeleton className="mt-5 h-10 w-full max-w-[900px] desktop:h-14" />
        <Skeleton className="mt-3 h-10 w-3/5 max-w-[600px] desktop:hidden" />
        <div className="mt-10 flex gap-2">
          <Skeleton className="h-11 w-24 rounded-full" />
          <Skeleton className="h-11 w-32 rounded-full" />
        </div>
        <div className="mt-3.5 border-t-2 border-line">
          {Array.from({ length: 3 }, (_, row) => (
            <div key={row} className="grid gap-3 border-b border-line py-5 wide:grid-cols-[150px_minmax(0,1fr)_190px_210px] wide:items-center wide:gap-6">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-7 w-4/5" />
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-11 w-28 wide:justify-self-end" />
            </div>
          ))}
        </div>
      </div>
    </output>
  );
}
