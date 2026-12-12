import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Localized } from "../core/types.js";
import { type ToggleProps, TranslatedText, editableValue } from "./translated-text.js";

const LABELS = { translated: "Machine translated", showOriginal: "Show original", showTranslation: "Show translation" };
const Toggle = ({ children, ...props }: ToggleProps) => (
  <button type="button" {...props}>
    {children}
  </button>
);
const TRANSLATED: Localized = {
  value: "Light pencil notes on the first pages",
  original: "Notes au crayon sur les premières pages",
  sourceLang: "fr",
  lang: "en",
  status: "translated",
};

describe("TranslatedText", () => {
  it("shows the translation with its label and lang, then the original with lang fr, and back", async () => {
    render(<TranslatedText field={TRANSLATED} labels={LABELS} toggle={Toggle} textProps={{ "data-slot": "offer-description" }} />);
    const text = () => document.querySelector("[data-slot=offer-description]")!;
    expect(text()).toHaveTextContent(TRANSLATED.value);
    expect(text()).toHaveAttribute("lang", "en");
    expect(screen.getByText(/Machine translated/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show original" }));
    expect(text()).toHaveTextContent(TRANSLATED.original);
    expect(text()).toHaveAttribute("lang", "fr");
    expect(screen.queryByText(/Machine translated/)).toBeNull();
    expect(screen.getByRole("button", { name: "Show translation" })).not.toHaveAttribute("aria-pressed");
    await userEvent.click(screen.getByRole("button", { name: "Show translation" }));
    expect(text()).toHaveTextContent(TRANSLATED.value);
  });

  it("a cached translation reads the same", () => {
    render(<TranslatedText field={{ ...TRANSLATED, status: "cached" }} labels={LABELS} toggle={Toggle} />);
    expect(screen.getByRole("button", { name: "Show original" })).toBeInTheDocument();
  });

  it.each(["original", "same-language", "not-configured", "disabled", "failed", "skipped"] as const)("%s: the original alone, no label", (status) => {
    render(<TranslatedText field={{ ...TRANSLATED, value: TRANSLATED.original, lang: "fr", status }} labels={LABELS} toggle={Toggle} />);
    expect(screen.getByText(TRANSLATED.original)).toHaveAttribute("lang", "fr");
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(/Machine translated/)).toBeNull();
  });

  it("renders the text as text, never HTML", () => {
    const field = { ...TRANSLATED, value: "<b>bold</b> <img src=x onerror=alert(1)>" };
    render(<TranslatedText field={field} labels={LABELS} toggle={Toggle} />);
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText(/<b>bold<\/b>/)).toBeInTheDocument();
  });

  it("the original alone carries its source language, whatever the field's lang says", () => {
    render(<TranslatedText field={{ ...TRANSLATED, value: TRANSLATED.original, lang: "en", status: "failed" }} labels={LABELS} toggle={Toggle} />);
    expect(screen.getByText(TRANSLATED.original)).toHaveAttribute("lang", "fr");
  });

  it("an unknown language leaves lang out", () => {
    render(<TranslatedText field={{ ...TRANSLATED, value: "Coins usés", original: "Coins usés", sourceLang: null, lang: null, status: "failed" }} labels={LABELS} toggle={Toggle} />);
    expect(screen.getByText("Coins usés")).not.toHaveAttribute("lang");
  });
});

describe("editableValue", () => {
  it("is always the shop's own words", () => {
    expect(editableValue(TRANSLATED)).toBe(TRANSLATED.original);
  });
});
