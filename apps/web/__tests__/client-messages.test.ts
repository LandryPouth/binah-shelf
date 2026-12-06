import { describe, expect, it } from "vitest";
import messages from "../messages/fr.json";
import { CLIENT_NAMESPACES, pickMessages } from "@/lib/client-messages";

describe("messages sent to the browser", () => {
  it("every page gets the reader bar and its live search, the shell, the states, the auth modal and the emailed-link copy, never the seller's or admin's", () => {
    const root = pickMessages(messages, CLIENT_NAMESPACES.root);
    expect(Object.keys(root).sort()).toEqual(["accountEmails", "app", "auth", "book", "liveSearch", "nav", "shell", "states"]);
    expect(root).not.toHaveProperty("sellerNav");
    expect(root).not.toHaveProperty("adminNav");
    expect(root).not.toHaveProperty("pages");
  });

  it("/account gets its own copy, the password fields and the « Renvoyer le lien » messages, never the seller's or admin's", () => {
    const account = pickMessages(messages, CLIENT_NAMESPACES.account);
    expect(Object.keys(account).sort()).toEqual(["accountEmails", "auth", "myAccount", "shell"]);
    expect(account).not.toHaveProperty("sellerNav");
    expect(account).not.toHaveProperty("adminNav");
  });

  it("« Mes livres » gets its own copy only (story 04-06, a refused row's « Supprimer »; story 05-01, « Corriger un stock »)", () => {
    expect(Object.keys(pickMessages(messages, CLIENT_NAMESPACES.myBooks))).toEqual(["myBooks", "stock"]);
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

  it("/sell/onboarding gets the steps' copy, its WhatsApp code step (story 03-02) and the shops' public words of its preview (03-03)", () => {
    const onboarding = pickMessages(messages, CLIENT_NAMESPACES.onboarding);
    expect(Object.keys(onboarding).sort()).toEqual(["onboarding", "phoneCode", "stores"]);
  });

  it("« Ma vitrine » gets its own copy, the shops' words and only the application's field errors (story 03-07)", () => {
    const storefront = pickMessages(messages, CLIENT_NAMESPACES.storefront);
    expect(Object.keys(storefront).sort()).toEqual(["onboarding", "storefront", "stores"]);
    expect(storefront.onboarding).toEqual({ errors: messages.onboarding.errors });
    expect(storefront).not.toHaveProperty("adminDesk");
  });

  it("/admin gets the guichet's copy and only the names it shows of the shops', books' and search's words (stories 03-04, 04-05)", () => {
    const admin = pickMessages(messages, CLIENT_NAMESPACES.admin);
    expect(Object.keys(admin).sort()).toEqual(["adminDesk", "book", "referenceFields", "search", "stores"]);
    expect(admin.stores).toEqual({ specialities: messages.stores.specialities, activityTypes: messages.stores.activityTypes });
    // Story 04-05: a copy's condition and a work's rayon in the book reference's detail, nothing else.
    expect(admin.book).toEqual({ conditions: messages.book.conditions, formats: messages.book.formats });
    expect(admin.search).toEqual({ filters: messages.search.filters });
    // « Corriger la fiche » draws the reference fields and their rules (review 04-05, P3-11; their own namespace since story 04-07): their labels and errors only.
    expect(admin.referenceFields).toEqual({ fields: messages.referenceFields.fields, errors: messages.referenceFields.errors });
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
