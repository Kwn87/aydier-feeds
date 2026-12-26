# aydier-feeds

Standalone generator for Aydier's **Google Shopping** and **Meta** product feeds.
It pulls products from the **Shopify Admin API**, writes static XML files to
`public/`, and a daily **GitHub Actions** job publishes them to fixed
**GitHub Pages** URLs. No database, no server, no UI — a cron script that runs and exits.

- **Source of truth for prices**: Shopify Markets presentment prices via
  `productVariant.contextualPricing` → the feed price always equals the price the
  storefront shows for that market (required for Google's price-match check).
- **Markets**: US/USD, CA/CAD, GB/GBP, plus one Google feed per local currency
  (`LOCAL_CURRENCY_MARKETS`), all in English. Adding one is config-only —
  see [Adding a market](#adding-a-market).

## Feeds produced

9 core files, plus the local-currency Google feeds below. Register the **per-market** feeds *or* the **global** feed for a given
market in the same GMC/Meta account — not both (duplicate item ids).

| File | Platform | Market(s) | Currency |
|---|---|---|---|
| `google-us.xml` | Google | US | USD |
| `google-ca.xml` | Google | CA | CAD |
| `google-gb.xml` | Google | GB | GBP |
| `meta-us.xml` | Meta | US | USD |
| `meta-ca.xml` | Meta | CA | CAD |
| `meta-gb.xml` | Meta | GB | GBP |
| `google.xml` | Google | US + CA + GB | per row (`g:feed_label` + currency) |
| `meta.xml` | Meta | US + CA + GB | per row (id suffixed by country) |
| `openai-us.csv` | OpenAI (ChatGPT) | US | USD |

**Local-currency Google feeds** (`google-de.xml`, `google-au.xml`, …): one file per
currency in `LOCAL_CURRENCY_MARKETS`, named after the currency's representative
country. They are registered in Merchant Center as **free listings only**, and the
countries each one targets are set on the Merchant Center data source (`google-de`
covers the euro area, `google-ch` also LI, `google-sn` also CI, `google-us` the
countries sold in USD). FR and GB are closed markets: do not target them. If a
market no longer returns its currency, its file is skipped and the log says so.

**Spanish Google feeds** (`google-us-es.xml`, `google-mx-es.xml`, …): the markets in
`SPANISH_MARKETS` again, with the storefront's Spanish texts and `/es` links. Texts
come from the Storefront API (`SHOPIFY_STOREFRONT_PUBLIC_TOKEN`, the site's public
token; without it these files are skipped); an untranslated product is left out.

Published URLs follow `https://<github-user>.github.io/aydier-feeds/<file>`, e.g.
`https://<github-user>.github.io/aydier-feeds/google-us.xml`.

## 1. Create the Shopify app (Dev Dashboard)

New custom apps can no longer be created in the Shopify admin — use the
[Dev Dashboard](https://dev.shopify.com):

1. **Dev Dashboard → Apps → Create app** → name it (e.g. `Aydier Feeds`).
2. Add **Admin API access scopes** `read_products` + `read_inventory`, then
   **release a version**.
3. **Install** the app on the Aydier store.
4. Open the app's **Settings** → copy **Client ID** and **Client secret**.

The generator exchanges those for a fresh 24h token each run (client credentials
grant), so there is no token to rotate. The app and store must be in the **same
Dev Dashboard organization**, or the grant returns `shop_not_permitted`.

Each market you feed must also be enabled in **Settings → Markets** (that's what
makes `contextualPricing` return real per-currency prices).

## 2. Run locally

```bash
cp .env.example .env      # fill SHOPIFY_STORE_DOMAIN + SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET
npm install
npm run generate          # writes public/*.xml and prints per-feed counts
npm run typecheck         # optional: TypeScript check
```

Expected output: `✓ google-us.xml — N rows … ok` for each feed.

## 3. Deploy (GitHub Actions + Pages)

1. Create a GitHub repo named **`aydier-feeds`** and push this project.
2. **Settings → Secrets and variables → Actions → Secrets** — add:
   - `SHOPIFY_STORE_DOMAIN` = `ckamit-nc.myshopify.com`
   - `SHOPIFY_CLIENT_ID` = your Dev Dashboard app Client ID
   - `SHOPIFY_CLIENT_SECRET` = your Dev Dashboard app Client secret
   - *(optional Variables)* `SITE_URL`, `SHOPIFY_API_VERSION`
3. **Settings → Pages → Build and deployment → Source = GitHub Actions**.
4. **Actions → Generate product feeds → Run workflow** to publish immediately.
   Thereafter it runs daily at 03:00 UTC.

## 4. Register the URLs

**Google Merchant Center** → Products → Feeds → Add primary feed → *Scheduled fetch*
→ paste the feed URL (use `google-us.xml` etc. per country, or `google.xml` if you
prefer one multi-country feed). Set the fetch time a couple of hours after 03:00 UTC.

**Meta Commerce Manager** → Catalog → Data sources → Add items → *Scheduled feed*
→ paste `meta-us.xml` (etc.) or `meta.xml`.

*Replacing an existing feed:* point the same GMC/Meta feed at the new GitHub Pages
URL and remove the old source once the new one ingests cleanly.

## Adding a market

Everything is driven by `src/config.ts`. To add e.g. Germany:

1. **Shopify**: enable the DE market (EUR + price rules) in Settings → Markets.
2. **Storefront**: add DE to `SUPPORTED_LOCALES` in the Hydrogen app so the
   `?currency=EUR` link renders EUR.
3. **This repo** — edit `src/config.ts`:
   ```ts
   MARKETS.DE = { country: 'DE', currency: 'EUR', language: 'en' };
   // add feeds:
   { id: 'google-de', platform: 'google', markets: ['DE'] },
   { id: 'meta-de',   platform: 'meta',   markets: ['DE'] },
   // and append 'DE' to the global feeds' markets arrays.
   ```
4. Push. Actions regenerates; `google-de.xml` / `meta-de.xml` appear at fixed URLs.

The Shopify query derives its per-market pricing automatically from `MARKETS`, so
no query/generator code changes. A market in a **new language** additionally needs
product translations in Shopify (titles/descriptions come from Shopify).

## Project layout

```
src/
  config.ts          markets + feed registry (edit this to add markets/feeds)
  index.ts           orchestrator: fetch once → generate → write → validate
  fetch-shopify.ts   Admin GraphQL, pagination, contextualPricing per market
  types.ts           normalized Product/Variant types
  generators/
    catalog.ts       field mapping + Google/Meta field lists
    google.ts        Google Merchant XML
    meta.ts          Meta catalog XML
  lib/
    xml.ts           RSS 2.0 + g: serializer
    html.ts          HTML → plain-text description
    shipping.ts      shipping policy + nested <g:shipping>
  validate.ts        required-field checks (logs, never blocks)
.github/workflows/generate-feeds.yml
```

See [`NOTES.md`](./NOTES.md) for the audit of the reference system this reproduces.
