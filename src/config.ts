import type { FeedConfig, Market } from './types';

// ---------------------------------------------------------------------------
// Central configuration — the single source of truth for markets and feeds.
// Adding a market = add a MARKETS entry + the feed rows below; nothing else in
// the codebase needs to change (the Shopify query derives its per-market pricing
// aliases from MARKETS, and every generator iterates FEEDS).
// ---------------------------------------------------------------------------

/**
 * Markets exposed by the feeds. Each MUST be enabled in Shopify Admin → Settings
 * → Markets (so contextualPricing returns the real presentment price/currency)
 * and, ideally, present in the storefront's SUPPORTED_LOCALES so the ?currency=
 * link renders the matching currency on the landing page.
 */
export const MARKETS: Record<string, Market> = {
  US: { country: 'US', currency: 'USD', language: 'en' },
  CA: { country: 'CA', currency: 'CAD', language: 'en' },
  GB: { country: 'GB', currency: 'GBP', language: 'en' },
};

/**
 * Local-currency markets that only get a `google-<country>` feed: one feed per
 * currency, keyed by the currency's representative country (same one as in the
 * storefront's SUPPORTED_LOCALES). Shared currencies need a single feed: DE
 * covers the euro area, CH also covers LI, SN also covers CI. Countries sold in
 * USD use google-us. FR and GB are left out on purpose (closed markets).
 * Which countries each feed targets is set on the Merchant Center data source.
 */
export const LOCAL_CURRENCY_MARKETS: Record<string, string> = {
  AE: 'AED',
  AO: 'AOA',
  AR: 'ARS',
  AU: 'AUD',
  BD: 'BDT',
  BR: 'BRL',
  CH: 'CHF',
  CL: 'CLP',
  CM: 'XAF',
  CO: 'COP',
  CR: 'CRC',
  CZ: 'CZK',
  DE: 'EUR',
  DK: 'DKK',
  DO: 'DOP',
  DZ: 'DZD',
  EG: 'EGP',
  ET: 'ETB',
  GE: 'GEL',
  GT: 'GTQ',
  HK: 'HKD',
  HU: 'HUF',
  ID: 'IDR',
  IL: 'ILS',
  IN: 'INR',
  JP: 'JPY',
  KE: 'KES',
  KH: 'KHR',
  KZ: 'KZT',
  LB: 'LBP',
  LK: 'LKR',
  MA: 'MAD',
  MU: 'MUR',
  MX: 'MXN',
  MY: 'MYR',
  MZ: 'MZN',
  NG: 'NGN',
  NI: 'NIO',
  NO: 'NOK',
  NP: 'NPR',
  NZ: 'NZD',
  PA: 'PAB',
  PE: 'PEN',
  PH: 'PHP',
  PK: 'PKR',
  PL: 'PLN',
  PY: 'PYG',
  RO: 'RON',
  SA: 'SAR',
  SE: 'SEK',
  SG: 'SGD',
  SN: 'XOF',
  TH: 'THB',
  TR: 'TRY',
  TW: 'TWD',
  TZ: 'TZS',
  UA: 'UAH',
  UG: 'UGX',
  UY: 'UYU',
  UZ: 'UZS',
  VN: 'VND',
  ZA: 'ZAR',
  ZM: 'ZMW',
};

for (const [country, currency] of Object.entries(LOCAL_CURRENCY_MARKETS)) {
  MARKETS[country] = { country, currency, language: 'en' };
}

/**
 * Markets that also get a Spanish feed (`google-<country>-es`): the US for its
 * Spanish speakers (google-us-es also serves EC and SV), DE for its euro prices
 * (google-de-es targets Spain only), and the Latin American currencies.
 */
export const SPANISH_MARKETS = [
  'US', 'DE', 'MX', 'AR', 'CL', 'CO', 'PE', 'GT', 'CR', 'DO', 'NI', 'PA', 'PY', 'UY',
];

/** Canonical storefront origin for product <link>s (see .env.example). */
// `||` (not `??`) so an unset CI Variable — which arrives as '' — falls back too.
export const SITE_URL = process.env.SITE_URL || 'https://aydier.com';

/** Store/brand name shown in feed channel headers and used as brand fallback. */
export const STORE_NAME = 'Aydier Fine Cutlery';
export const BRAND_FALLBACK = 'Aydier';

/** Seller name and return terms for the OpenAI feed (source: /pages/returns). */
export const OPENAI_SELLER_NAME = 'Aydier';
export const RETURN_POLICY = { days: 30, url: 'https://aydier.com/pages/returns' };

/**
 * Google product category applied when a product has no Shopify taxonomy
 * category. Shopify's taxonomy is Google-aligned, so category.fullName is passed
 * through verbatim when present; this is only the fallback for uncategorized items.
 */
export const DEFAULT_GOOGLE_CATEGORY =
  'Home & Garden > Kitchen & Dining > Kitchen Tools & Utensils > Kitchen Knives';

/**
 * The feeds to generate. 9 files total: 6 per-market (one currency each, clean
 * to register as per-country feeds in GMC) and 2 global multi-market files
 * (all markets in one file), plus 1 OpenAI CSV. Register the per-market feeds OR the global one for
 * a given market in the same GMC/Meta account — not both (duplicate item ids).
 */
export const FEEDS: FeedConfig[] = [
  // Per-market: 1 market → single-currency file.
  { id: 'google-us', platform: 'google', markets: ['US'] },
  { id: 'google-ca', platform: 'google', markets: ['CA'] },
  { id: 'google-gb', platform: 'google', markets: ['GB'] },
  { id: 'meta-us', platform: 'meta', markets: ['US'] },
  { id: 'meta-ca', platform: 'meta', markets: ['CA'] },
  { id: 'meta-gb', platform: 'meta', markets: ['GB'] },
  // Global multi-market: all markets in one file, per-row feed_label + currency.
  { id: 'google', platform: 'google', markets: ['US', 'CA', 'GB'] },
  { id: 'meta', platform: 'meta', markets: ['US', 'CA', 'GB'] },
  // ChatGPT (OpenAI): CSV, US only — its standard upload targets the US.
  { id: 'openai-us', platform: 'openai', markets: ['US'] },
  // Google free listings: one file per local currency (google-de, google-au, ...).
  ...Object.keys(LOCAL_CURRENCY_MARKETS).map(
    (country): FeedConfig => ({
      id: `google-${country.toLowerCase()}`,
      platform: 'google',
      markets: [country],
    }),
  ),
  // Same prices, Spanish texts and /es links.
  ...SPANISH_MARKETS.map(
    (country): FeedConfig => ({
      id: `google-${country.toLowerCase()}-es`,
      platform: 'google',
      markets: [country],
      language: 'es',
    }),
  ),
];
