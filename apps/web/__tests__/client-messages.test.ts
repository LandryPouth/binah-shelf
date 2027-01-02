import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import messages from "../messages/fr.json";
import english from "../messages/en.json";
import { CLIENT_NAMESPACES, pickMessages } from "@/lib/client-messages";

/** Every leaf key of a message tree, as `group.part.key`. */
function leafKeys(tree: object, prefix = ""): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "object" && value !== null ? leafKeys(value, `${prefix}${key}.`) : [`${prefix}${key}`],
  );
}

describe("English messages (stories 12-01, 12-03)", () => {
  it("every fr key exists in en: the pending registry is gone, nothing French is laid under an /en page", async () => {
    const translated = new Set(leafKeys(english));
    expect(leafKeys(messages).filter((key) => !translated.has(key))).toEqual([]);
    // en.json holds no key French does not have.
    const french = new Set(leafKeys(messages));
    expect(leafKeys(english).filter((key) => !french.has(key))).toEqual([]);
    const registry = await import("@/lib/client-messages");
    expect("PENDING_EN_NAMESPACES" in registry).toBe(false);
    expect("messagesFor" in registry).toBe(false);
  });

  it("every English plural has its other form, and none is a French word copied", () => {
    const entries = leafKeys(english).map((key) => [key, key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], english) as string] as const);
    const plurals = entries.filter(([, text]) => /, plural,/.test(text));
    expect(plurals.length).toBeGreaterThan(50);
    for (const [key, text] of plurals) expect(`${key}: ${/other \{/.test(text)}`).toBe(`${key}: true`);
    // A sample of words only French writes, outside proper names and what users typed (city names stay).
    const french = /\b(le|la|les|des|du|une|vous|votre|vos|est|pas|avec|pour|dans|sur|livre|boutique|panier|réessayez)\b/i;
    const allowed = new Set(["myAccount.delete.field", "myAccount.errors.confirmation"]);
    expect(entries.filter(([key, text]) => !allowed.has(key) && french.test(text.replace(/\{[^{}]*\}/g, ""))).map(([key]) => key)).toEqual([]);
    // A price written the French way, « {price} F » or « 7 500 F »: English writes « 7,500 FCFA » (review 1 P2).
    expect(entries.filter(([, text]) => /(\}|\d) F\b/.test(text)).map(([key]) => key)).toEqual([]);
  });

  it("the language switcher's words reach every page, in both languages", () => {
    expect(CLIENT_NAMESPACES.root).toContain("language");
    expect(messages.language).toEqual({ label: "Langue", fr: "Français", en: "English" });
    expect(english.language).toEqual({ label: "Language", fr: "Français", en: "English" });
  });
});

describe("messages sent to the browser", () => {
  it("every page gets the reader bar and its live search, the shell, the states, the auth modal and the emailed-link copy, never the seller's or admin's", () => {
    const root = pickMessages(messages, CLIENT_NAMESPACES.root);
    // Story 15-03: the live search says which title matched, and the book page lists the other titles.
    expect(Object.keys(root).sort()).toEqual(["accountEmails", "app", "auth", "book", "language", "liveSearch", "myAccount", "nav", "search", "shell", "states", "terms", "titleAlias", "translation"]);
    // The search panel's shelves: their names, « Tout voir » and the words of a book's price, nothing else of the search page.
    expect(Object.keys(root.search as object).sort()).toEqual(["card", "discover", "filters"]);
    expect(root.search).toMatchObject({ filters: { rayonChips: messages.search.filters.rayonChips } });
    // Story 13-03: « Supprimer mon compte » from the acceptance step, and nothing else of « Mon compte ».
    expect(Object.keys(root.myAccount as object).sort()).toEqual(["delete", "errors", "reauth"]);
    expect(root).not.toHaveProperty("sellerNav");
    expect(root).not.toHaveProperty("adminNav");
    expect(root).not.toHaveProperty("pages");
  });

  it("/account gets its own copy, the password fields and the « Renvoyer le lien » messages, never the seller's or admin's", () => {
    const account = pickMessages(messages, CLIENT_NAMESPACES.account);
    // Story 11-03: « Ce qu'on vous envoie » and its WhatsApp code step.
    expect(Object.keys(account).sort()).toEqual(["accountEmails", "auth", "language", "myAccount", "notificationPrefs", "phoneCode", "ratings", "shell"]);
    // Story 18-04: « Ce que disent les boutiques » and the tags' names, not the shop's nor the owner's words.
    expect(Object.keys(account.ratings!).sort()).toEqual(["account", "tags"]);
    expect(account).not.toHaveProperty("sellerNav");
    expect(account).not.toHaveProperty("adminNav");
  });

  it("« Mes livres » gets its own copy only (story 04-06, a refused row's « Supprimer »; story 05-01, « Corriger un stock »; story 05-02, « Réservé » and the refusal below the held copies; story 05-03, « Derniers mouvements »; story 05-04, « Stock bas » and « Alerte stock bas à »)", () => {
    const myBooks = pickMessages(messages, CLIENT_NAMESPACES.myBooks);
    expect(Object.keys(myBooks)).toEqual(["myBooks", "stock", "stockHistory", "stockHolds", "stockAlerts", "studio", "storefront"]);
    // Story 10-03: the suspension's band only, never the rest of « Ma boutique ».
    expect(myBooks.storefront).toEqual({ suspended: messages.storefront.suspended });
  });

  it("« Vos colis » gets its copy and the suspension's band only (story 10-03)", () => {
    expect(pickMessages(messages, CLIENT_NAMESPACES.sellerParcels)).toEqual({ sellerParcels: messages.sellerParcels, storefront: { suspended: messages.storefront.suspended } });
  });

  it("« Préparer un colis » gets the suspension's band too: a suspended shop reads its parcel under it (story 10-03, review 2)", () => {
    expect(pickMessages(messages, CLIENT_NAMESPACES.sellerParcel).storefront).toEqual({ suspended: messages.storefront.suspended });
  });

  it("« Préparer un colis » gets the handover's words only, not the reader's orders copy (browser pass 16-04)", () => {
    expect(pickMessages(messages, CLIENT_NAMESPACES.sellerParcel).orders).toEqual({ slot: messages.orders.slot, weekdays: messages.orders.weekdays, delays: messages.orders.delays });
  });

  it("the reader's dispute and « Préparer un colis » get « Langue : » of a copy (story 15-15)", () => {
    for (const segment of [CLIENT_NAMESPACES.orderDispute, CLIENT_NAMESPACES.sellerParcel]) {
      expect(pickMessages(messages, segment).copyLanguage).toEqual(messages.copyLanguage);
    }
  });

  it("seller pages get the seller bar instead of the reader's", () => {
    const seller = pickMessages(messages, CLIENT_NAMESPACES.seller);
    expect(seller).toHaveProperty("sellerNav", messages.sellerNav);
    expect(seller).toHaveProperty("accountEmails", messages.accountEmails);
    expect(seller).not.toHaveProperty("nav");
  });

  it("/search gets the edition labels and « Autres éditions de ce livre » of an ISBN search (story 04-01)", () => {
    const search = pickMessages(messages, CLIENT_NAMESPACES.search);
    expect(search).toHaveProperty("catalogEditions", messages.catalogEditions);
    // A shop's « Le rayon » searches too, with the same cards.
    expect(pickMessages(messages, CLIENT_NAMESPACES.stores)).toHaveProperty("catalogEditions", messages.catalogEditions);
  });

  it("/search and a shop's « Le rayon » get the line under a card found by another title (story 15-03)", () => {
    expect(pickMessages(messages, CLIENT_NAMESPACES.search)).toHaveProperty("titleAlias", messages.titleAlias);
    expect(pickMessages(messages, CLIENT_NAMESPACES.stores)).toHaveProperty("titleAlias", messages.titleAlias);
  });

  it("/shelf gets its own copy and what its cards read (condition names, « Plus en stock »)", () => {
    const shelf = pickMessages(messages, CLIENT_NAMESPACES.shelf);
    // « Langue : » of a kept copy in another language (story 15-15).
    expect(Object.keys(shelf).sort()).toEqual(["book", "copyLanguage", "search", "shelf"]);
  });

  it("/sell/onboarding gets the steps' copy, its WhatsApp code step (story 03-02), the shops' public words of its preview (03-03) and the contact warnings (14-02)", () => {
    const onboarding = pickMessages(messages, CLIENT_NAMESPACES.onboarding);
    expect(Object.keys(onboarding).sort()).toEqual(["contactGuard", "onboarding", "phoneCode", "stores"]);
  });

  it("« Ma vitrine » gets its own copy, the shops' words, only the application's field errors (story 03-07) and the contact warnings (14-02)", () => {
    const storefront = pickMessages(messages, CLIENT_NAMESPACES.storefront);
    expect(Object.keys(storefront).sort()).toEqual(["contactGuard", "onboarding", "storefront", "stores"]);
    expect(storefront.onboarding).toEqual({ errors: messages.onboarding.errors });
    expect(storefront).not.toHaveProperty("adminDesk");
  });

  it("/admin gets the guichet's copy and only the names it shows of the shops' words (story 03-04; no book sheet since 04-08)", () => {
    const admin = pickMessages(messages, CLIENT_NAMESPACES.admin);
    expect(Object.keys(admin).sort()).toEqual(["adminDesk", "book", "stores"]);
    expect(admin.stores).toEqual({ specialities: messages.stores.specialities, activityTypes: messages.stores.activityTypes });
    // A « Signalement » row names the copy's condition (story 10-05): the names only, nothing else of the book page.
    expect(admin.book).toEqual({ conditions: messages.book.conditions });
  });

  it("a group or a part missing from the messages is left out, not sent as undefined", () => {
    expect(pickMessages({ app: { name: "x" } }, ["app", "ghost", "app.ghost", "ghost.part"])).toEqual({ app: { name: "x" } });
    expect(pickMessages({ app: { name: "x", title: "y" } }, ["app.name"])).toEqual({ app: { name: "x" } });
  });
});

describe("copy decisions of 28/11", () => {
  const text = JSON.stringify(messages);

  it("the cart is « panier » everywhere, never « sac »", () => {
    expect(text).not.toMatch(/\bsac\b/i);
    expect(messages.nav.tabs.cart).toBe("Panier");
    expect(messages.nav.cart).toMatch(/^Mon panier, /);
  });

  it("« Mon étagère » is the reader's wish list only; the seller's stock is « Mes livres »", () => {
    expect(messages.nav.shelf).toBe("Mon étagère");
    expect(messages.sellerNav.items.stock).toBe("Mes livres");
    expect(messages.sellerNav.tabs.stock).toBe("Livres");
  });

  it("the error page promises nothing it cannot check", () => {
    expect(messages.states.error.description).toBe("Rien n’a été validé pendant l’erreur. Réessayez, ou revenez à l’accueil.");
  });
});

describe("an API code's sentence reaches the browser (review 12-02 round 2)", () => {
  // The client components that say an API refusal by its code (`errorText` reads `errors.*`), and their segment.
  const SAYS_CODES: Record<string, keyof typeof CLIENT_NAMESPACES> = {
    "components/cart/add-to-cart.tsx": "addToCart",
    "components/cart/cart-view.tsx": "cart",
    "components/checkout/checkout-view.tsx": "checkout",
    "components/seller/settings/delivery-settings.tsx": "sellerSettings",
    // Story 08-05: « Réglages » › Versements.
    "components/seller/settings/payout-settings.tsx": "sellerSettings",
    "components/seller/studio/listing-studio.tsx": "listingForm",
    "components/requests/request-form.tsx": "requests",
    "components/requests/requests-board.tsx": "requests",
    "components/seller/requests/seller-requests.tsx": "sellerRequests",
  };

  it("each segment whose component calls errorText carries the errors group", () => {
    for (const [file, segment] of Object.entries(SAYS_CODES)) {
      expect(readFileSync(join(__dirname, "..", file), "utf8"), file).toContain("errorText(");
      expect(CLIENT_NAMESPACES[segment], segment).toContain("errors");
    }
  });

  it("a new component that calls errorText is named here, with its segment", () => {
    const web = join(__dirname, "..");
    const callers = ["components", "app"].flatMap((dir) =>
      (readdirSync(join(web, dir), { recursive: true }) as string[])
        // The `errorText` of lib/api-errors (a form may have its own local helper of that name).
        .filter((file) => /\.tsx?$/.test(file) && /import \{[^}]*\berrorText\b[^}]*\} from "@\/lib\/api-errors"/.test(readFileSync(join(web, dir, file), "utf8")))
        .map((file) => `${dir}/${file.split("\\").join("/")}`),
    );
    expect(callers.sort()).toEqual(Object.keys(SAYS_CODES).sort());
  });
});

describe("a refused field's rule reaches the browser (review 12-02 round 1, P1-1)", () => {
  // The client components that say a 400's field by its rule (`validationText` reads `validation.*`), and their segment.
  const SAYS_RULES: Record<string, keyof typeof CLIENT_NAMESPACES> = {
    "components/checkout/checkout-view.tsx": "checkout",
    "components/seller/settings/delivery-settings.tsx": "sellerSettings",
    // Story 15-06: « Ajouter un livre » and « Modifier » are one studio.
    "components/seller/studio/listing-studio.tsx": "listingForm",
  };

  it("each segment whose component calls validationText carries the validation group", () => {
    for (const [file, segment] of Object.entries(SAYS_RULES)) {
      expect(readFileSync(join(__dirname, "..", file), "utf8"), file).toContain("validationText(");
      expect(CLIENT_NAMESPACES[segment], segment).toContain("validation");
    }
  });

  it("a new component that calls validationText is named here, with its segment", () => {
    const web = join(__dirname, "..");
    const callers = ["components", "app"].flatMap((dir) =>
      (readdirSync(join(web, dir), { recursive: true }) as string[])
        .filter((file) => file.endsWith(".tsx") && readFileSync(join(web, dir, file), "utf8").includes("validationText("))
        .map((file) => `${dir}/${file.split("\\").join("/")}`),
    );
    expect(callers.sort()).toEqual(Object.keys(SAYS_RULES).sort());
  });
});

describe("the service fee's words reach the pages that show them (story 08-03)", () => {
  const web = join(__dirname, "..");
  // The client components that read `serviceFee.*`, or render the line that does, and the page each one is on.
  const SHOWS_FEE: Record<string, string> = {
    "components/cart/cart-view.tsx": "app/[locale]/(reader)/cart/page.tsx",
    "components/cart/order-view.tsx": "app/[locale]/(reader)/orders/[ref]/page.tsx",
    "components/checkout/checkout-view.tsx": "app/[locale]/(reader)/checkout/page.tsx",
  };

  it("the segment each page really wraps them in carries the serviceFee group", () => {
    for (const [component, page] of Object.entries(SHOWS_FEE)) {
      const source = readFileSync(join(web, page), "utf8");
      expect(source, page).toContain(`"@/${component.replace(".tsx", "")}"`);
      const segment = /<ClientMessages segment="(\w+)">/.exec(source)?.[1] as keyof typeof CLIENT_NAMESPACES;
      expect(CLIENT_NAMESPACES[segment], `${page}: ${segment}`).toContain("serviceFee");
    }
  });

  it("a new component that shows the fee is named here, with its page", () => {
    const readers = ["components", "app"]
      .flatMap((dir) =>
        (readdirSync(join(web, dir), { recursive: true }) as string[])
          .filter((file) => file.endsWith(".tsx"))
          .map((file) => `${dir}/${file.split("\\").join("/")}`),
      )
      .filter((file) => file !== "components/orders/service-fee-line.tsx" && /orders\/service-fee-line|["(]serviceFee[."]/.test(readFileSync(join(web, file), "utf8")));
    expect(readers.sort()).toEqual(Object.keys(SHOWS_FEE).sort());
  });
});
