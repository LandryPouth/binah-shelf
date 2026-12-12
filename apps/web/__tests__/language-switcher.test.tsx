import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
import french from "../messages/fr.json";
import { LanguageSwitcher } from "@/components/shell/language-switcher";
import { LocaleSync } from "@/components/shell/locale-sync";
import { localeMemory, planLocaleSync, saveLocale } from "@/lib/locale-client";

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
  vi.restoreAllMocks();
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
    // Every signed-in page lines this browser up with its account first (LocaleSync).
    localeMemory.markSynced("u1");
    renderIn("fr", <LanguageSwitcher signedIn />);
    await userEvent.click(screen.getByRole("radio", { name: "English" }));
    expect(replace).toHaveBeenCalledWith("/en/search?q=amal");
    expect(document.cookie).toContain("NEXT_LOCALE=en");
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/v1/me",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ locale: "en" }) }),
    );
    // The PATCH is still in flight: the page did not wait for it; the choice is kept for u1.
    expect(localeMemory.pending("u1")).toBe("en");
  });

  it("signed out: the page and the cookie change, nothing is sent", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    renderIn("fr", <LanguageSwitcher />);
    await userEvent.click(screen.getByRole("radio", { name: "English" }));
    expect(replace).toHaveBeenCalledWith("/en/search?q=amal");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("switching with the sign-in modal open moves its `next` too: /fr/?modal=login&next=/fr/cart → next=/en/cart (review 12-01 round 3)", async () => {
    window.history.replaceState(null, "", "/fr?modal=login&next=%2Ffr%2Fcart");
    renderIn("fr", <LanguageSwitcher />);
    await userEvent.click(screen.getByRole("radio", { name: "English" }));
    expect(replace).toHaveBeenCalledWith("/en?modal=login&next=%2Fen%2Fcart");
  });

  it("a failed PATCH is logged and sent again at the next page load", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 500 }));
    localeMemory.markSynced("u1");
    renderIn("fr", <LanguageSwitcher signedIn />);
    await userEvent.click(screen.getByRole("radio", { name: "English" }));
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    expect(localeMemory.pending("u1")).toBe("en");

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

  it("the sign-in modal's `next` follows the account too: /fr/search?modal=login&next=/fr/cart → next=/en/cart (review 12-01 round 2)", async () => {
    window.history.replaceState(null, "", "/fr/search?modal=login&next=%2Ffr%2Fcart");
    await act(async () => {
      renderIn("fr", <LocaleSync userId="u1" accountLocale="en" pageLocale="fr" />);
    });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/en/search?modal=login&next=%2Fen%2Fcart");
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
    // Just signed up on /en: the account carries the page's language, so the page stays (review 12-01 P1).
    expect(planLocaleSync({ ...base, pageLocale: "en", accountLocale: "en", syncedUserId: null })).toEqual({ cookie: "en", goTo: undefined, markSynced: true });
  });

  it("a choice left pending by one account never reaches the next one on this browser (review 12-01 P2)", async () => {
    // A is lined up, switches to Français, the PATCH fails: the choice stays pending for A.
    localeMemory.markSynced("A");
    const failing = vi.fn<typeof fetch>().mockRejectedValue(new Error("offline"));
    await saveLocale("fr", failing);
    expect(localeMemory.pending("A")).toBe("fr");
    // B signs in on the same browser (A signed out): nothing of A's is sent for B.
    expect(localeMemory.pending("B")).toBeNull();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    window.history.replaceState(null, "", "/en");
    await act(async () => {
      renderIn("en", <LocaleSync userId="B" accountLocale="en" pageLocale="en" />);
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    // And a sign-out forgets A's pending choice altogether.
    localeMemory.forget();
    expect(localeMemory.pending("A")).toBeNull();
  });

  it("a failed choice older than a day is dropped, so it never overwrites a newer one made elsewhere (review 12-01 round 2)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      localeMemory.markSynced("A");
      await saveLocale("en", vi.fn<typeof fetch>().mockRejectedValue(new Error("offline")));
      expect(localeMemory.pending("A")).toBe("en");
      vi.setSystemTime(Date.now() + 23 * 60 * 60 * 1000);
      expect(localeMemory.pending("A")).toBe("en");
      vi.setSystemTime(Date.now() + 2 * 60 * 60 * 1000);
      expect(localeMemory.pending("A")).toBeNull();
      expect(window.localStorage.getItem("binah:locale-pending")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("a choice made before this browser knows any account is not kept with no owner (review 12-01 round 2)", async () => {
    await saveLocale("en", vi.fn<typeof fetch>().mockRejectedValue(new Error("offline")));
    expect(window.localStorage.getItem("binah:locale-pending")).toBeNull();
  });

  it("without localStorage, a later page of the same visit leaves the URL alone (review 12-01)", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    window.history.replaceState(null, "", "/fr/search");
    await act(async () => {
      renderIn("fr", <LocaleSync userId="u9" accountLocale="en" pageLocale="fr" />);
    });
    expect(replace).toHaveBeenCalledTimes(1);
    replace.mockReset();
    await act(async () => {
      renderIn("fr", <LocaleSync userId="u9" accountLocale="en" pageLocale="fr" />);
    });
    expect(replace).not.toHaveBeenCalled();
  });
});
