"use client";

import { PHONE_CODE_RULES } from "@binah/shared";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@binah/ui/components/input-otp";
import { Label } from "@binah/ui/components/label";
import { cn } from "@binah/ui/lib/utils";
import { Fragment, useRef, type ClipboardEvent, type KeyboardEvent, type Ref } from "react";

type CodeBoxesProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** How many digits: the phone code's six by default; the handover code's four (story 09-01). */
  length?: number;
  /** Called once the last digit is typed or pasted, and with Entrée on a whole code not yet refused. */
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
 * one field for a screen reader. After a wrong code the boxes empty at the next digit typed; a
 * whole code pasted (or autofilled) replaces what they hold.
 */
export function CodeBoxes({ id, label, value, onChange, onComplete, invalid, disabled, describedBy, ref, length = PHONE_CODE_RULES.codeLength }: CodeBoxesProps) {
  const LENGTH = length;
  // The digits of a paste in progress (set in the capture phase, before InputOTP's own paste
  // handler inserts them at the caret and calls `change`).
  const pasted = useRef<string | null>(null);
  // The six digits last handed to `onComplete` by typing or pasting. InputOTP can report the same
  // sixth digit twice before the parent re-renders with the new `value`; without this the code
  // would be checked twice (CI flake of « Entrée checks six digits again… », story 01-06).
  const completed = useRef<string | null>(null);

  function apply(digits: string) {
    onChange(digits);
    if (digits.length < LENGTH) completed.current = null;
    else if (digits !== value && digits !== completed.current) {
      completed.current = digits;
      onComplete(digits);
    }
  }

  function change(raw: string) {
    const paste = pasted.current;
    pasted.current = null;
    // A whole code pasted (six digits or more) replaces what the boxes hold, whatever the caret:
    // InputOTP would insert it at the caret and keep one digit after a refused code (review P2-3).
    if (paste !== null && paste.length >= LENGTH) return apply(paste.slice(0, LENGTH));
    const fresh = invalid && raw.startsWith(value) ? raw.slice(value.length) : null;
    // After a refused code, a change bringing six new digits or more (autofill) is a new code…
    if (fresh !== null && fresh.replace(/[^0-9]/g, "").length >= LENGTH) return apply(fresh.replace(/[^0-9]/g, "").slice(0, LENGTH));
    // …and the next digit typed starts a new one.
    const typed = fresh !== null && fresh.length > 0 ? fresh : raw;
    apply(typed.replace(/[^0-9]/g, "").slice(0, LENGTH));
  }

  function onPasteCapture(event: ClipboardEvent<HTMLInputElement>) {
    pasted.current = (event.clipboardData?.getData("text/plain") ?? "").replace(/[^0-9]/g, "");
  }

  function onPaste() {
    // InputOTP called `change` with nothing new (same value): the paste is applied here.
    const paste = pasted.current;
    pasted.current = null;
    if (paste !== null && paste.length >= LENGTH) apply(paste.slice(0, LENGTH));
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
        onPasteCapture={onPasteCapture}
        onPaste={onPaste}
        containerClassName="gap-2 has-disabled:opacity-45"
        className="cursor-text disabled:cursor-default"
      >
        {/* Six boxes read as two groups of three; four as one group. */}
        {groupsOf(LENGTH).map((group, index) => (
          <Fragment key={group[0]}>
            {index > 0 ? <span aria-hidden="true" className="w-2" /> : null}
            <InputOTPGroup aria-hidden="true" className="gap-2 rounded-none">
              {group.map(slot)}
            </InputOTPGroup>
          </Fragment>
        ))}
      </InputOTP>
    </div>
  );
}

/** The slots' indexes by group: halves past four digits, one group otherwise. */
function groupsOf(length: number): number[][] {
  const all = Array.from({ length }, (_, index) => index);
  if (length <= 4) return [all];
  const half = Math.ceil(length / 2);
  return [all.slice(0, half), all.slice(half)];
}
