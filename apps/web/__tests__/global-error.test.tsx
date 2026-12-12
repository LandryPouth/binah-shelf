import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const captureException = vi.fn();
vi.mock("@sentry/nextjs", () => ({ captureException: (error: unknown) => captureException(error) }));
vi.mock("@binah/ui/globals.css", () => ({}));

const { default: GlobalError } = await import("@/app/global-error");

function at(pathname: string) {
  window.history.pushState({}, "", pathname);
}

describe("global error page (root layout failed)", () => {
  afterEach(() => {
    at("/");
    captureException.mockClear();
  });

  it("French by default: the error state with « Réessayer », reported once", () => {
    at("/fr/cart");
    const error = Object.assign(new Error("layout broke"), { digest: "9c1d" });
    render(<GlobalError error={error} />, { container: document.documentElement });
    expect(screen.getByRole("alert")).toHaveTextContent("Quelque chose s’est mal passé.");
    expect(screen.getByRole("heading", { level: 1, name: "Quelque chose s’est mal passé." })).toBeInTheDocument();
    expect(screen.getByText("réf. 9c1d")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
    expect(captureException).toHaveBeenCalledWith(error);
    expect(captureException).toHaveBeenCalledOnce();
    expect(document.documentElement.lang).toBe("fr");
  });

  it("English under /en, reported too", () => {
    at("/en/books");
    const error = new Error("layout broke");
    render(<GlobalError error={error} />, { container: document.documentElement });
    expect(screen.getByRole("heading", { level: 1, name: "Something went wrong." })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("en");
    expect(captureException).toHaveBeenCalledWith(error);
  });

  it("« Réessayer » reloads the page (the failed layout is rebuilt)", () => {
    const reload = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, pathname: "/", reload } as Location);
    render(<GlobalError error={new Error("x")} />, { container: document.documentElement });
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(reload).toHaveBeenCalledOnce();
  });
});
