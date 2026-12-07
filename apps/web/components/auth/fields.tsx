"use client";

import { Button } from "@binah/ui/components/button";
import { Input } from "@binah/ui/components/input";
import { Label } from "@binah/ui/components/label";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { type ComponentProps, type ReactNode, useState } from "react";

/**
 * The form fields of the account screens (sign-in and sign-up, reset, « Mon compte »): one
 * look, one aria wiring, one « Afficher / Masquer » on every password.
 */
export const fieldClass = "h-12 rounded-field border-line bg-surface px-3.5 text-[15px] text-ink";

type FieldProps = {
  id: string;
  label: string;
  /** Marks the input invalid, described by `describedBy` (its error line). */
  invalid?: boolean;
  describedBy?: string;
  /** Beside the label, on its right (« Mot de passe oublié ? »). */
  labelAside?: ReactNode;
  /** Under the input (its error line). */
  children?: ReactNode;
};

function FieldLabel({ id, label, aside }: { id: string; label: string; aside?: ReactNode }) {
  if (!aside)
    return (
      <Label htmlFor={id} className="mb-2 text-[13px] text-ink-2">
        {label}
      </Label>
    );
  return (
    <div className="mb-2 flex items-baseline justify-between">
      <Label htmlFor={id} className="text-[13px] text-ink-2">
        {label}
      </Label>
      {aside}
    </div>
  );
}

export function TextField({
  id,
  label,
  invalid,
  describedBy,
  labelAside,
  children,
  className,
  ...input
}: FieldProps & Omit<ComponentProps<typeof Input>, "id" | "children">) {
  return (
    <div>
      <FieldLabel id={id} label={label} aside={labelAside} />
      <Input
        id={id}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? describedBy : undefined}
        className={cn(fieldClass, className)}
        {...input}
      />
      {children}
    </div>
  );
}

/** A password field with its « Afficher / Masquer » toggle. */
export function PasswordField({
  id,
  label,
  invalid,
  describedBy,
  labelAside,
  children,
  ...input
}: FieldProps & Omit<ComponentProps<typeof Input>, "id" | "type" | "children" | "className">) {
  const t = useTranslations("auth.fields");
  const [shown, setShown] = useState(false);
  return (
    <div>
      <FieldLabel id={id} label={label} aside={labelAside} />
      <div className="relative">
        <Input
          id={id}
          type={shown ? "text" : "password"}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={cn(fieldClass, "pr-24")}
          {...input}
        />
        <Button
          variant="bare"
          type="button"
          onClick={() => setShown((value) => !value)}
          aria-label={shown ? t("hideLabel") : t("showLabel")}
          aria-pressed={shown}
          className="absolute top-1/2 right-1 min-h-10 -translate-y-1/2 cursor-pointer rounded-button px-3 text-[12.5px] font-medium text-accent-strong focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {shown ? t("hide") : t("show")}
        </Button>
      </div>
      {children}
    </div>
  );
}
