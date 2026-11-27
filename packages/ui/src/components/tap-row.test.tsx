import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TapRow } from "./tap-row.tsx";

describe("TapRow", () => {
  it("enter and space activate", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<TapRow label="Recevoir" value="Livraison à domicile" extra="1 500 F" onClick={onClick} />);
    const row = screen.getByRole("button", { name: /Recevoir.*Livraison à domicile.*1 500 F/ });
    row.focus();
    await user.keyboard("{Enter}");
    expect(onClick).toHaveBeenCalledTimes(1);
    await user.keyboard(" ");
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("renders key, value, extra and a chevron", () => {
    const { container } = render(<TapRow label="L’exemplaire" value="Neuf · 2 photos" extra="Voir" onClick={() => {}} />);
    expect(screen.getByText("L’exemplaire")).toBeVisible();
    expect(screen.getByText("Neuf · 2 photos")).toBeVisible();
    expect(screen.getByText("Voir")).toBeVisible();
    expect(container.querySelector('[data-slot="tap-row-chevron"]')).toHaveAttribute("aria-hidden", "true");
  });

  it("renders a link with href, or through the app's link component", () => {
    function AppLink(props: React.ComponentProps<"a">) {
      return <a data-app-link="" {...props} />;
    }
    render(
      <>
        <TapRow value="Mes commandes" hint="1 en route" href="/account/orders" />
        <TapRow value="Aide" href="/help" linkAs={AppLink} />
      </>,
    );
    expect(screen.getByRole("link", { name: /Mes commandes/ })).toHaveAttribute("href", "/account/orders");
    expect(screen.getByRole("link", { name: /Aide/ })).toHaveAttribute("data-app-link");
  });
});
