# NOTES — Étape 0 audit & design record

This project reproduces the feed **format and business rules** of the existing
**Sanghamoon** system, but sourced from the Aydier Shopify store and published as
static files. This file records what was audited and the decisions made.

## The reference system (Sanghamoon)

`sanghamoon` (sibling repo, Next.js 16 + Prisma, store "Sangha Moon") generated
Google + Meta feeds. It has **no Shopify** — products lived in its own Postgres.
Canonical code: `sanghamoon/src/lib/feeds/`.

- `catalogs/google.ts`, `catalogs/meta.ts` — declarative field lists. Both emit
  **RSS 2.0 XML** with `xmlns:g="http://base.google.com/ns/1.0"`.
- `transforms/index.ts` — the real logic (id, title, price/sale, availability,
  images, link, shipping, feed_label…).
- `serializers/xml.ts` — `serializeXml` + `escapeXml` (ported here to `lib/xml.ts`).
- `generator.ts` — filtering + one row per (product × variant × market).
- Served **dynamically** at `/api/feeds/[channelSlug]` from DB `FeedChannel` rows;
  a daily cron refreshed FX and warmed channels. Multi-market presets:
  `en → US,CA,GB,AU,NZ,IE`. Prices were USD-base + external FX (`open.er-api.com`).

## Rules reproduced (Sanghamoon → Aydier/Shopify)

| Feed field | Rule (unchanged in spirit) | Aydier/Shopify source |
|---|---|---|
| `g:id` | variant id, SKU-first | `variant.sku` else numeric variant id. Multi-market **Meta** file suffixes `_<country>` (Meta needs globally-unique ids); Google keeps a stable id + `g:feed_label`. |
| `g:item_group_id` | only for real variants | numeric product id, only when the product has a non-default variant axis |
| `title` | product + variant detail | `title` + non-default `selectedOptions` joined ` / ` (Shopify's default `Title`/`Default` axis is skipped) |
| `description` | short desc, cleaned | `descriptionHtml` → plain text (`lib/html.ts`) |
| `link` | canonical + market param | `https://aydier.com/products/<handle>?variant=<id>&currency=<CUR>` — **`?currency=` matches the storefront resolver** (Aydier uses currency, not `?market=`) |
| `g:image_link` / `g:additional_image_link` | primary + rest (cap 9) | variant image ?? featured ?? first; remaining images capped at 9 |
| `g:price` / `g:sale_price` | regular vs sale | if `compareAtPrice > price` → `g:price`=compareAt, `g:sale_price`=price; else just `g:price`=price. Per-market currency. |
| `g:availability` | inventory | `!tracked` or `inventoryPolicy=CONTINUE` or `qty>0` → `in_stock`, else `out_of_stock` |
| `g:condition` | lowercase, default new | static `new` |
| `g:brand` | store name | `vendor` ?? `Aydier` |
| `g:gtin` / `g:identifier_exists` | GTIN or "no" | `variant.barcode`; `identifier_exists=yes` iff barcode present |
| `g:google_product_category` | product field | Shopify taxonomy `category.fullName` (Google-aligned) ?? default (Kitchen Knives) |
| `g:product_type` | category | Shopify `productType` |
| `g:shipping_weight` | "<g> g" | `inventoryItem.measurement.weight` → grams (omitted when 0) |
| `g:shipping` | nested free standard | `lib/shipping.ts` (handling 1–3d, transit 7–14d, price 0) per market |
| `g:feed_label` / `g:content_language` | per row (Google) | market country / `en` — Google only |

**Google-only extras Meta omits:** `feed_label`, `content_language`,
`identifier_exists`, `shipping`, `shipping_weight`.

## Key improvements / deviations

- **Pricing = Shopify Markets, not external FX.** Verified live (2026-07-02):
  `contextualPricing` returns configured presentment prices with rounding — e.g.
  Santoku `$49.99` → `CA$72.00` / `£38.00` (a raw FX would give ~CA$68); the
  on-sale 3-piece set `$89.99`(was `$137.99`) → `CA$130`(was `199`) / `£69`(was
  `105`). These equal the storefront's `@inContext` prices → **feed price == site
  price**. This is why Sanghamoon's FX pipeline is dropped.
- **Static files, not dynamic routes.** GitHub Actions writes `public/*.xml` to
  Pages; no server, no DB, no `FeedChannel` table. Feeds are chosen in `config.ts`.
- **English-only.** No translations layer (Aydier is EN across all markets).
- **MPN** intentionally omitted (no manufacturer part number source; SKU is not an
  MPN — same stance as the reference). Aydier products currently have no barcode →
  `identifier_exists=no`, which is expected, not an error.

## Not reproduced (N/A for Aydier)

DB-backed `FeedChannel` / `FeedPlatformMapping` / `ProductFeedOverride`, the admin
console, per-product override/exclusion rows (replaced by an optional `filter` per
feed in `config.ts`), the FX cron, and translations.

## Regression / validation approach

Sanghamoon was a different store, so a like-for-like product-count comparison
isn't meaningful. Instead: `validate.ts` checks required fields per platform and
logs incomplete rows without blocking, and `index.ts` prints each feed's row count
vs the expected `activeProducts × variants × markets`.
