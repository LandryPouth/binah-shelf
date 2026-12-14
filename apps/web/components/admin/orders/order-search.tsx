"use client";

import { ORDER_REF_PATTERN } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { Input } from "@binah/ui/components/input";
import { Label } from "@binah/ui/components/label";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { routes } from "@/lib/navigation";

/**
 * « Une commande » (story 09-03): the owner types the ref the reader or the shop gave
 * (« BNH-1612-0042 », any case) and opens its page. A ref that is not one is said under the field.
 */
export function OrderSearch({ initial = "" }: { initial?: string }) {
  const t = useTranslations("adminOrders.search");
  const router = useRouter();
  const id = useId();
  const [ref, setRef] = useState(initial);
  const [wrong, setWrong] = useState(false);

  return (
    <form
      className="flex max-w-[560px] flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const value = ref.trim().toUpperCase();
        if (!ORDER_REF_PATTERN.test(value)) return setWrong(true);
        router.push(`${routes.adminOrders}/${value}`);
      }}
    >
      <Label htmlFor={`${id}-ref`} className="text-[13px] font-normal text-ink-2">
        {t("label")}
      </Label>
      <div className="flex gap-2.5">
        <Input
          id={`${id}-ref`}
          value={ref}
          placeholder="BNH-1612-0042"
          maxLength={24}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={wrong || undefined}
          aria-describedby={wrong ? `${id}-wrong` : undefined}
          onChange={(event) => {
            setRef(event.target.value);
            setWrong(false);
          }}
          className="h-11 rounded-field border-line bg-surface px-3.5 font-mono text-[15px] text-ink uppercase"
        />
        <Button type="submit" variant="ink" className="h-11 shrink-0 rounded-full px-5">
          {t("open")}
        </Button>
      </div>
      {wrong ? (
        <p id={`${id}-wrong`} role="alert" className="text-[13px] text-danger">
          {t("wrong")}
        </p>
      ) : null}
    </form>
  );
}
