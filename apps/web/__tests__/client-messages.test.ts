import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import messages from "../messages/fr.json";
import english from "../messages/en.json";
import { CLIENT_NAMESPACES, messagesFor, PENDING_EN_NAMESPACES, pickMessages } from "@/lib/client-messages";

/** Every leaf key of a message tree, as `group.part.key`. */
function leafKeys(tree: object, prefix = ""): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "object" && value !== null ? leafKeys(value, `${prefix}${key}.`) : [`${prefix}${key}`],
  );
}

describe("English messages (story 12-01)", () => {
  it("en keys complete outside PENDING_EN_NAMESPACES: a key missing from en.json is named", () => {
    const pending = new Set<string>(PENDING_EN_NAMESPACES);
    const translated = new Set(leafKeys(english));
    const missing = leafKeys(messages).filter((key) => !pending.has(key.split(".")[0]!) && !translated.has(key));
    expect(missing).toEqual([]);
    // en.json holds no key French does not have.
    const french = new Set(leafKeys(messages));
    expect(leafKeys(english).filter((key) => !french.has(key))).toEqual([]);
  });

  it("an /en page lays French only under the pending namespaces, never a raw key", () => {
    const en = messagesFor("en", messages, english) as typeof messages;
    // /search is still pending: its words are French, not missing…
    expect(PENDING_EN_NAMESPACES).toContain("search");
    const { card: frenchCard, ...frenchSearch } = messages.search;
    const { card: englishCard, ...pendingSearch } = en.search;
    expect(pendingSearch).toEqual(frenchSearch);
    // …except the book cards the English home shows (review 12-01 round 2): English, every key.
    expect(Object.keys(englishCard).sort()).toEqual(Object.keys(frenchCard).sort());
    expect(englishCard.from).toBe("from");
    // A translated namespace stays English.
    expect(en.nav.tabs.home).toBe("Home");
    expect(en.home.hero.submit).toBe("Search");
    // Outside the list, nothing French is laid under: a key dropped from en.json stays missing.
    const partial = messagesFor("en", { nav: { a: "fr-a", b: "fr-b" }, search: { a: "fr-a", b: "fr-b" } }, { nav: { a: "en-a" }, search: { a: "en-a" } }, ["search"]);
    expect(partial).toEqual({ nav: { a: "en-a" }, search: { a: "en-a", b: "fr-b" } });
    expect(messagesFor("fr", messages, english)).toBe(messages);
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
    expect(Object.keys(root).sort()).toEqual(["accountEmails", "app", "auth", "book", "language", "liveSearch", "nav", "shell", "states", "translation"]);
    expect(root).not.toHaveProperty("sellerNav");
    expect(root).not.toHaveProperty("adminNav");
    expect(root).not.toHaveProperty("pages");
  });

  it("/account gets its own copy, the password fields and the « Renvoyer le lien » messages, never the seller's or admin's", () => {
    const account = pickMessages(messages, CLIENT_NAMESPACES.account);
    expect(Object.keys(account).sort()).toEqual(["accountEmails", "auth", "language", "myAccount", "shell"]);
    expect(account).not.toHaveProperty("sellerNav");
    expect(account).not.toHaveProperty("adminNav");
  });

  it("« Mes livres » gets its own copy only (story 04-06, a refused row's « Supprimer »; story 05-01, « Corriger un stock »; story 05-02, « Réservé » and the refusal below the held copies; story 05-03, « Derniers mouvements »; story 05-04, « Stock bas » and « Alerte stock bas à »)", () => {
    expect(Object.keys(pickMessages(messages, CLIENT_NAMESPACES.myBooks))).toEqual(["myBooks", "stock", "stockHistory", "stockHolds", "stockAlerts"]);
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

  it("/shelf gets its own copy and what its cards read (condition names, « Plus en stock »)", () => {
    const shelf = pickMessages(messages, CLIENT_NAMESPACES.shelf);
    expect(Object.keys(shelf).sort()).toEqual(["book", "search", "shelf"]);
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
    expect(Object.keys(admin).sort()).toEqual(["adminDesk", "stores"]);
    expect(admin.stores).toEqual({ specialities: messages.stores.specialities, activityTypes: messages.stores.activityTypes });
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
    "components/seller/listing-form.tsx": "listingForm",
    "components/seller/listing-editor.tsx": "listingForm",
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
