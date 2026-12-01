"use client";

import { PHONE_CODE_RULES } from "@binah/shared";
import { cn } from "@binah/ui/lib/utils";
import { type KeyboardEvent, type Ref, useState } from "react";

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
 * The six boxes of the Code-whatsapp boards: one real input (numeric keyboard, the phone's
 * one-time-code autofill, paste) laid over six drawn boxes, so the code is one field for a
 * screen reader. After a wrong code the boxes empty at the next digit typed.
 */
export function CodeBoxes({ id, label, value, onChange, onComplete, invalid, disabled, describedBy, ref }: CodeBoxesProps) {
  const [focused, setFocused] = useState(false);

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

  const box = (index: number) => {
    const current = focused && !disabled && index === Math.min(value.length, LENGTH - 1) && value.length < LENGTH;
    return (
      <span
        key={index}
        className={cn(
          "grid h-14 w-11 place-items-center rounded-field bg-surface font-mono text-[24px] text-ink shadow-line desktop:h-[60px] desktop:w-12",
          current && "ring-2 ring-accent ring-inset",
          invalid && "text-danger ring-2 ring-danger ring-inset",
        )}
      >
        {value[index] ?? ""}
      </span>
    );
  };

  return (
    <div className="relative w-fit">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        ref={ref}
        id={id}
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        // One more after a wrong code, so the next digit can start the new one.
        maxLength={invalid ? LENGTH + 1 : LENGTH}
        value={value}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(event) => change(event.target.value)}
        onKeyDown={onKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className="absolute inset-0 z-10 h-full w-full cursor-text bg-transparent text-transparent caret-transparent opacity-0 outline-none"
      />
      <div aria-hidden="true" className={cn("flex items-center gap-2", disabled && "opacity-45")}>
        {[0, 1, 2].map(box)}
        <span className="w-2" />
        {[3, 4, 5].map(box)}
      </div>
    </div>
  );
}
