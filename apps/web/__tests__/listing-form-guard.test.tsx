import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONTACT_WARNING_DELAY_MS } from "@/components/seller/contact-warning";
import { BookFields } from "@/components/seller/book-fields";
import { CopyFields } from "@/components/seller/copy-fields";
import { type BookErrors, type BookValues, EMPTY_BOOK } from "@/lib/book-fields";
import { messagesFor } from "@/lib/client-messages";
import { saveListing } from "@/lib/my-books";
import { type CopyErrors, type CopyValues, checkCopy, EMPTY_COPY, readRefusal } from "@/lib/seller-listings";
import english from "../messages/en.json";
import french from "../messages/fr.json";
import { renderWithIntl } from "./intl";

vi.mock("@/components/seller/price-hint", () => ({ PriceHint: () => null }));
vi.mock("@/lib/seller-listings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/seller-listings")>()),
  searchEditions: vi.fn(async () => ({ ok: true, items: [] })),
}));

function Harness({ errors = {} }: { errors?: CopyErrors }) {
  const [values, setValues] = useState<CopyValues>(EMPTY_COPY);
  return <CopyFields id="c" values={values} errors={errors} attempt={0} onChange={(patch) => setValues((v) => ({ ...v, ...patch }))} />;
}

function BookHarness({ errors = {} }: { errors?: BookErrors }) {
  const [values, setValues] = useState<BookValues>(EMPTY_BOOK);
  return (
    <BookFields
      id="b"
      values={values}
      errors={errors}
      attempt={0}
      filled={false}
      isbnOther={null}
      onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
      onPick={() => undefined}
      onNotApproved={() => undefined}
    />
  );
}

describe("the listing form warns about contact details while typing (story 14-02)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("a phone in the description: the warning appears under the field once typing pauses", async () => {
    renderWithIntl(<Harness />);
    const description = screen.getByLabelText("Votre description (facultatif)");
    fireEvent.change(description, { target: { value: "Très bon état, appelez le 6 99 12 34 56" } });
    // Not while the seller is still typing.
    expect(screen.queryByText(/Retirez le numéro de téléphone/)).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(CONTACT_WARNING_DELAY_MS));
    const warning = screen.getByText("Retirez le numéro de téléphone : les lecteurs commandent sur Binah.");
    expect(description).toHaveAttribute("aria-invalid", "true");
    expect(description.getAttribute("aria-describedby")).toContain(warning.id);

    // Book numbers: the warning goes.
    fireEvent.change(description, { target: { value: "ISBN 978-2-07-036822-8, 2e édition 2019, 352 pages, 12 000 F" } });
    await act(() => vi.advanceTimersByTimeAsync(CONTACT_WARNING_DELAY_MS));
    expect(screen.queryByText(/Retirez/)).toBeNull();
    expect(description).not.toHaveAttribute("aria-invalid");
  });

  it("on /en the same warning is said in English (the form's own words stay French until listingForm is translated)", async () => {
    render(
      <NextIntlClientProvider locale="en" messages={messagesFor("en", french, english)}>
        <Harness />
      </NextIntlClientProvider>,
    );
    const description = screen.getByLabelText("Votre description (facultatif)");
    fireEvent.change(description, { target: { value: "Very good condition, call 6 99 12 34 56" } });
    await act(() => vi.advanceTimersByTimeAsync(CONTACT_WARNING_DELAY_MS));
    expect(screen.getByText("Remove the phone number: readers order on Binah.")).toBeInTheDocument();
    expect(screen.queryByText(/Retirez/)).toBeNull();
  });

  it("the API's refusal says the reason under the field", () => {
    const refusal = readRefusal({ code: "VALIDATION_FAILED", details: [{ field: "description", rules: ["TEXT_CONTAINS_EMAIL"] }] });
    expect(refusal?.fields).toEqual({ description: "contact:email" });
    renderWithIntl(<Harness errors={refusal!.fields} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Retirez l’adresse e-mail : les lecteurs commandent sur Binah.");
  });

  it("« Enregistrer » still sends: the form's own checks never refuse a contact detail, the API decides", () => {
    expect(checkCopy({ ...EMPTY_COPY, condition: "GOOD", price: "2 500", description: "appelez le 6 99 12 34 56" })).toEqual({});
  });

  it("a description saved before the guard is not sent again when left as it is; an edited one is", async () => {
    const sent: unknown[] = [];
    const send = vi.fn(async (_url: unknown, init?: RequestInit) => {
      sent.push(JSON.parse(init!.body as string));
      return Response.json({});
    }) as unknown as typeof fetch;
    const copy = { id: "l1", edition: { id: "e1" }, description: "appelez le 6 99 12 34 56" } as Parameters<typeof saveListing>[0];
    const values = { ...EMPTY_COPY, condition: "GOOD" as const, price: "3 000", description: "appelez le 6 99 12 34 56 " };
    await saveListing(copy, null, values, [], send);
    expect(sent[0]).not.toHaveProperty("description");
    await saveListing(copy, null, { ...values, description: "Coin corné" }, [], send);
    expect(sent[1]).toMatchObject({ description: "Coin corné" });
  });

  it("the book's title and author warn too; the API's refusal on the author says why (owner, 12/12/2026)", async () => {
    renderWithIntl(<BookHarness />);
    const title = screen.getByRole("combobox", { name: /Titre/ });
    fireEvent.change(title, { target: { value: "Ville cruelle, WhatsApp 699 12 34 56" } });
    await act(() => vi.advanceTimersByTimeAsync(CONTACT_WARNING_DELAY_MS));
    const warning = screen.getByText("Retirez le numéro de téléphone : les lecteurs commandent sur Binah.");
    expect(title).toHaveAttribute("aria-invalid", "true");
    expect(title.getAttribute("aria-describedby")).toContain(warning.id);
    // A title with numbers is a title.
    fireEvent.change(title, { target: { value: "Les 1001 nuits, tome 2" } });
    await act(() => vi.advanceTimersByTimeAsync(CONTACT_WARNING_DELAY_MS));
    expect(screen.queryByText(/Retirez/)).toBeNull();

    const refusal = readRefusal({ code: "VALIDATION_FAILED", details: [{ field: "book.author", rules: ["TEXT_CONTAINS_EMAIL"] }] });
    expect(refusal?.book).toEqual({ author: "contact:email" });
  });

  it("the API's refusal on the book is said under its field", () => {
    renderWithIntl(<BookHarness errors={{ publisher: "contact:link" }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Retirez le lien : les lecteurs commandent sur Binah.");
  });
});
