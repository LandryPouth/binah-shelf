import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

vi.mock("next/navigation", () => ({ usePathname: () => "/nope", useRouter: () => ({ refresh: vi.fn() }) }));

const { default: NotFound } = await import("@/app/not-found");
const { ErrorScreen } = await import("@/components/shell/error-screen");
const { PLACEHOLDER_PAGES, PlaceholderPage } = await import("@/components/shell/placeholder-page");

describe("states", () => {
  // The 404 status of an unknown URL is Next's; checked with curl on `next dev` (tasks.md Result).
  it("not found state", async () => {
    renderWithIntl(<NotFound />);
    expect(screen.getByRole("heading", { level: 2, name: "Cette page a été rangée ailleurs." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Retour à l’accueil" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Chercher un livre" })).toHaveAttribute("href", "/search");
    // Inside the reader's frame, like every board of `Etats`.
    expect(screen.getByRole("navigation", { name: "Principale" })).toBeInTheDocument();
  });

  it("error boundary shows retry", () => {
    const reset = vi.fn();
    renderWithIntl(<ErrorScreen error={Object.assign(new Error("boom"), { digest: "7f3a" })} reset={reset} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Quelque chose a coincé de notre côté.");
    expect(screen.getByText("réf. 7f3a")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(reset).toHaveBeenCalledOnce();
  });

  it("the error state never shows the error message", () => {
    renderWithIntl(<ErrorScreen error={new Error("database password=hunter2")} reset={() => {}} />);
    expect(screen.getByRole("alert")).not.toHaveTextContent("hunter2");
    expect(screen.queryByText(/réf\./)).not.toBeInTheDocument();
  });

  it.each(PLACEHOLDER_PAGES)("placeholder %s names its future content in French", async (page) => {
    const copy = (messages.pages as Record<string, { label: string; title: string; description: string }>)[page];
    expect(copy?.description).toMatch(/^Ici : /);
    renderWithIntl(<PlaceholderPage page={page} />);
    expect(screen.getByRole("heading", { level: 2, name: copy!.title })).toBeInTheDocument();
    expect(screen.getByText(copy!.description)).toBeInTheDocument();
  });
});
