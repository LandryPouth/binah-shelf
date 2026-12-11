# Story 14-06 — Les livres et les boutiques se trouvent sur Google

## User Value

Someone searching « Ville cruelle prix Yaoundé » or a shop's name finds Binah's book page or the shop page, with its price in francs CFA and its availability in the result. Private pages (account, cart, orders, seller and admin areas) are never indexed. Each page says which language version it is and where the other one lives.

**Must land first:** story 12-01 (`/fr` and `/en` URLs) for `hreflang`.

## Requirements

- Ported from bethl `apps/web/lib/seo.ts` (`SITE_URL`, `NOINDEX_METADATA`), `apps/web/components/json-ld.tsx` (safe serialisation against `</script>`), `apps/web/app/sitemap.ts`, `apps/web/app/robots.ts`:
  - `SITE_URL` from `NEXT_PUBLIC_SITE_URL` (required in production, `http://localhost:3000` in dev);
  - `robots.txt`: allow public pages; disallow `/*/account`, `/*/cart`, `/*/checkout`, `/*/orders`, `/*/seller`, `/*/admin`, `/api`; points to the sitemap; on a preview deployment (`VERCEL_ENV !== 'production'`) disallow everything;
  - `sitemap.xml`: home, search, every published book page `/books/<slug>` with at least one listing and every approved shop `/stores/<slug>`, in both locales with `alternates.languages`; paginated through a public API list endpoint (add `GET /v1/catalog/sitemap?cursor=` if none returns slugs and `updatedAt`), revalidated hourly; an API failure yields the static pages, never a 500;
  - `NOINDEX_METADATA` on the private route groups' layouts (`(reader)/account`, `cart`, `checkout`, `orders`, `(seller)`, `(admin)`, `(connexion)`, `(onboarding)`, `(dev)`).
- Metadata: each book page and shop page has `title`, `description` (from the book's summary or shop's tagline, plain, ≤ 160 chars), canonical URL, `alternates.languages` (`fr`, `en`, `x-default` → `/fr`), Open Graph image (the cover / shop banner already on Cloudinary).
- JSON-LD (via `json-ld.tsx`):
  - book page: `Book` (name, author, isbn when known, image) with `offers` as `AggregateOffer` (`priceCurrency: "XAF"`, `lowPrice`, `highPrice`, `offerCount`, `availability` InStock / OutOfStock from the offers shown, rule P5);
  - shop page: `BookStore` (a `LocalBusiness`) with name, address, city, `openingHours` when set, url.
- No reader data in metadata.

## Acceptance Criteria

- [ ] Given a book with 2 in-stock offers at 12 000 F and 14 500 F, when `/fr/books/<slug>` renders, then its JSON-LD has `Book` with `AggregateOffer` `XAF` 12000–14500, `offerCount` 2, InStock, and the `<script>` content cannot be closed by a title containing `</script>`.
- [ ] Given `/sitemap.xml`, when fetched with 3 published books and 2 approved shops (one pending), then it lists home, search, the 3 books and the 2 approved shops in fr and en with alternates, and not the pending shop.
- [ ] Given the API down, when `/sitemap.xml` is fetched, then it answers 200 with the static pages.
- [ ] Given `/fr/account`, `/en/cart`, `/fr/seller/orders`, `/fr/admin`, when rendered, then each has `<meta name="robots" content="noindex, nofollow">`; given a public book page, then none.
- [ ] Given a preview deployment, when `/robots.txt` is fetched, then it disallows everything; given production, then it lists the private paths and the sitemap.

## Edge Cases

- A withdrawn book (no offer left) stays in the sitemap with OutOfStock (its page still exists, rule P5); a book page that 404s is never listed.
- `llms.txt` and generated OG images are out of scope (bethl has them; later).

## UX

None visible; metadata only.

## Out of Scope

Search Console registration (human, epic 13); `llms.txt`; generated Open Graph images; structured data for reviews.
