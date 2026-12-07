import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { CodeBoxes } = await import("@/components/onboarding/code-boxes");

describe("CodeBoxes sends one code once (story 01-06)", () => {
  it("the same six digits reported twice before the parent re-renders call onComplete once", () => {
    const onComplete = vi.fn();
    // `value` never follows: the parent has not re-rendered between the two reports.
    render(<CodeBoxes id="code" label="Code à 6 chiffres" value="" onChange={() => {}} onComplete={onComplete} />);
    const field = screen.getByLabelText("Code à 6 chiffres");
    fireEvent.change(field, { target: { value: "471903" } });
    fireEvent.change(field, { target: { value: "471903" } });
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith("471903");
  });

  it("a new code after digits were removed is sent again", () => {
    const onComplete = vi.fn();
    render(<CodeBoxes id="code" label="Code à 6 chiffres" value="" onChange={() => {}} onComplete={onComplete} />);
    const field = screen.getByLabelText("Code à 6 chiffres");
    fireEvent.change(field, { target: { value: "471903" } });
    fireEvent.change(field, { target: { value: "4719" } });
    fireEvent.change(field, { target: { value: "471903" } });
    expect(onComplete).toHaveBeenCalledTimes(2);
  });
});
