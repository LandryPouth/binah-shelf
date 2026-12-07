"use client";

import { PHONE_CODE_RULES } from "@binah/shared";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@binah/ui/components/input-otp";
import { Label } from "@binah/ui/components/label";
import { cn } from "@binah/ui/lib/utils";
import type { KeyboardEvent, Ref } from "react";

const LENGTH = PHONE_CODE_RULES.codeLength;

type CodeBoxesProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Called once the sixth digit is typed or pasted, and with Entrée on six digits not yet refused. */
  onComplete: (code: string) => void;
  /** The boxes hold a refused code: drawn in red, emptied at the next digit. */
  invalid?: boolean;
  disabled?: boolean;
  describedBy?: string;
  ref?: Ref<HTMLInputElement>;
};

/**
 * The six boxes of the Code-whatsapp boards: shadcn's `InputOTP`, one real input (numeric
 * keyboard, the phone's one-time-code autofill, paste) laid over six drawn slots, so the code is
 * one field for a screen reader. After a wrong code the boxes empty at the next digit typed.
 */
export function CodeBoxes({ id, label, value, onChange, onComplete, invalid, disabled, describedBy, ref }: CodeBoxesProps) {
  function change(raw: string) {
    // A wrong code: the next digit typed starts a new one (a paste replaces it whole).
    const typed = invalid && raw.startsWith(value) && raw.length > value.length ? raw.slice(value.length) : raw;
    const digits = typed.replace(/[^0-9]/g, "").slice(0, LENGTH);
    onChange(digits);
    if (digits.length === LENGTH && digits !== value) onComplete(digits);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      // A refused code is never sent again: the next digit starts a new one.
      if (value.length === LENGTH && !invalid) onComplete(value);
    }
  }

  // A slot is lit while it is the next to fill (InputOTP's active slot); none once six are typed.
  const slot = (index: number) => (
    <InputOTPSlot
      key={index}
      index={index}
      className={cn(
        "h-14 w-11 rounded-field border-0 bg-surface font-mono text-[24px] text-ink shadow-line transition-none first:rounded-field first:border-0 last:rounded-field desktop:h-[60px] desktop:w-12 [&>div]:hidden",
        "data-[active=true]:z-auto data-[active=true]:border-0 data-[active=true]:ring-2 data-[active=true]:ring-accent data-[active=true]:ring-inset",
        invalid && "text-danger ring-2 ring-danger ring-inset data-[active=true]:ring-danger",
      )}
    />
  );

  return (
    <div className="w-fit">
      <Label htmlFor={id} className="sr-only">
        {label}
      </Label>
      <InputOTP
        ref={ref}
        id={id}
        name="code"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        // One more than the code: a paste with a space (« 471 905 ») arrives whole, and after a
        // wrong code the next digit can start the new one. `change` keeps six digits at most.
        maxLength={LENGTH + 1}
        pasteTransformer={(text) => text.replace(/[^0-9]/g, "")}
        // No room pushed for a password manager badge: the boxes keep their place (as the old field).
        pushPasswordManagerStrategy="none"
        value={value}
        onChange={change}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onKeyDown={onKeyDown}
        containerClassName="gap-2 has-disabled:opacity-45"
        className="cursor-text disabled:cursor-default"
      >
        <InputOTPGroup aria-hidden="true" className="gap-2 rounded-none">
          {[0, 1, 2].map(slot)}
        </InputOTPGroup>
        <span aria-hidden="true" className="w-2" />
        <InputOTPGroup aria-hidden="true" className="gap-2 rounded-none">
          {[3, 4, 5].map(slot)}
        </InputOTPGroup>
      </InputOTP>
    </div>
  );
}
