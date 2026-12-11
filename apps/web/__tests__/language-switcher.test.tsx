import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
import french from "../messages/fr.json";
import { LanguageSwitcher } from "@/components/shell/language-switcher";
import { LocaleSync } from "@/components/shell/locale-sync";
import { planLocaleSync } from "@/lib/locale-client";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh: vi.fn(), push: vi.fn() }) }));

function renderIn(locale: "fr" | "en", ui: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "en" ? english : french}>
      {ui}
    </NextIntlClientProvider>,
  );
}

function clearCookie() {
  document.cookie = "NEXT_LOCALE=; path=/; max-age=0";
}

beforeEach(() => {
  replace.mockReset();
  window.localStorage.clear();
  clearCookie();
  window.history.replaceState(null, "", "/fr/search?q=amal");
});

describe("language switcher (story 12-01)", () => {
  it("radio group named Language, its two options in their own words, the page's one checked", () => {
    renderIn("en", <LanguageSwitcher />);
    const group = screen.getByRole("radiogroup", { name: "Language" });
    const options = within(group).getAllByRole("radio");
    expect(options.map((option) => option.textContent)).toEqual(["Français", "English"]);
    expect(within(group).getByRole("radio", { name: "English" })).toHaveAttribute("aria-checked", "true");
    expect(within(group).getByRole("radio", { name: "Français" })).toHaveAttribute("aria-checked", "false");
    expect(within(group).getByRole("radio", { name: "Français" })).toHaveAttribute("lang", "fr");
    // Never « FR » nor a flag.
    expect(group.textContent).not.toMatch(/\bFR\b|\bEN\b/);
  });

  it("is « Langue » on a French page", () => {
    renderIn("fr", <LanguageSwitcher />);
    expect(screen.getByRole("radiogroup", { name: "Langue" })).toBeInTheDocument();
  });

  it("choosing English replaces the route and patches me, without waiting", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(() => {}));
    renderIn("fr", <LanguageSwitcher signedIn />);
    await userEvent.click(screen.getByRole("radio", { name: "English" }));
    expect(replace).toHaveBeenCalledWith("/en/search?q=amal");
    expect(document.cookie).toContain("NEXT_LOCALE=en");
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/v1/me",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ locale: "en" }) }),
    );
    // The PATCH is still in flight: the page did not wait for it.
    expect(window.localStorage.getItem("binah:locale-pending")).toBe("en");
  });

  it("signed out: the page and the cookie change, nothing is sent", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    renderIn("fr", <LanguageSwitcher />);
    await userEvent.click(screen.getByRole("radio", { name: "English" }));
    expect(replace).toHaveBeenCalledWith("/en/search?q=amal");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("a failed PATCH is logged and sent again at the next page load", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 500 }));
    renderIn("fr", <LanguageSwitcher signedIn />);
    await userEvent.click(screen.getByRole("radio", { name: "English" }));
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    expect(window.localStorage.getItem("binah:locale-pending")).toBe("en");

    // Next page load, now in English, the account still French: sent again, then forgotten.
    fetchSpy.mockResolvedValue(new Response("{}", { status: 200 }));
    window.localStorage.setItem("binah:locale-synced", "u1");
    await act(async () => {
      renderIn("en", <LocaleSync userId="u1" accountLocale="fr" pageLocale="en" />);
    });
    await vi.waitFor(() => expect(window.localStorage.getItem("binah:locale-pending")).toBeNull());
    expect(fetchSpy).toHaveBeenLastCalledWith("/api/v1/me", expect.objectContaining({ body: JSON.stringify({ locale: "en" }) }));
    expect(replace).toHaveBeenCalledTimes(1);
  });
});

describe("the account's language on sign-in (story 12-01)", () => {
  it("account locale sets the cookie and redirects once: a fresh browser signing in on /fr/search lands on /en/search", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await act(async () => {
      renderIn("fr", <LocaleSync userId="u1" accountLocale="en" pageLocale="fr" />);
    });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/en/search?q=amal");
    expect(document.cookie).toContain("NEXT_LOCALE=en");
    expect(fetchSpy).not.toHaveBeenCalled();

    // Already lined up: a shared /fr link opened later stays French.
    replace.mockReset();
    await act(async () => {
      renderIn("fr", <LocaleSync userId="u1" accountLocale="en" pageLocale="fr" />);
    });
    expect(replace).not.toHaveBeenCalled();
  });

  it("an account without a language gets the page's: signing in on /en saves en", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    window.history.replaceState(null, "", "/en");
    await act(async () => {
      renderIn("en", <LocaleSync userId="u2" accountLocale={null} pageLocale="en" />);
    });
    expect(fetchSpy).toHaveBeenCalledWith("/api/v1/me", expect.objectContaining({ method: "PATCH", body: JSON.stringify({ locale: "en" }) }));
    expect(replace).not.toHaveBeenCalled();
    expect(document.cookie).toContain("NEXT_LOCALE=en");
  });

  it("the plan, case by case", () => {
    const base = { userId: "u", pageLocale: "fr" as const, pendingLocale: null };
    expect(planLocaleSync({ ...base, accountLocale: "en", syncedUserId: null })).toEqual({ cookie: "en", goTo: "en", markSynced: true });
    expect(planLocaleSync({ ...base, accountLocale: "fr", syncedUserId: "other" })).toEqual({ cookie: "fr", goTo: undefined, markSynced: true });
    expect(planLocaleSync({ ...base, accountLocale: "en", syncedUserId: "u" })).toEqual({ markSynced: false });
    expect(planLocaleSync({ ...base, accountLocale: null, syncedUserId: "u" })).toEqual({ save: "fr", cookie: undefined, markSynced: false });
    expect(planLocaleSync({ ...base, accountLocale: "fr", syncedUserId: "u", pendingLocale: "en" })).toEqual({ save: "en", markSynced: false });
  });
});
