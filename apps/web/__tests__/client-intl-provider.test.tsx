import { render, screen } from "@testing-library/react";
import { useTranslations } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClientIntlProvider } from "@/components/shell/client-intl-provider";

function Missing() {
  const t = useTranslations("cart");
  return <p data-testid="text">{t("gone")}</p>;
}

const renderMissing = () =>
  render(
    <ClientIntlProvider locale="en" messages={{ cart: { kept: "Kept" } }}>
      <Missing />
    </ClientIntlProvider>,
  );

describe("a client component's missing message (story 12-07, review 3)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("never shows its key in production, and is logged", () => {
    vi.stubEnv("NODE_ENV", "production");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    renderMissing();
    expect(screen.getByTestId("text").textContent).toBe("");
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/^\[i18n\] missing message: .*cart\.gone/));
    log.mockRestore();
  });

  it("shows its key in development, so it is seen on the page", () => {
    vi.stubEnv("NODE_ENV", "development");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    renderMissing();
    expect(screen.getByTestId("text").textContent).toBe("cart.gone");
    log.mockRestore();
  });
});
