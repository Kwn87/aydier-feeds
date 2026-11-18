import type { FeedConfig, Market, Product } from './types';

/** Every knife and knife set carries this Shopify tag (39/39 on 2026-11-18). */
const KNIFE_TAG = 'Kitchen Knife';
const isKnife = (product: Product): boolean => product.tags.includes(KNIFE_TAG);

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
  // UK: knives cannot be sold or shipped there (import restrictions); every
  // other product (cutting boards, …) can. Note the Shopify "United Kingdom"
  // market must be ACTIVE for those GB rows to be purchasable.
  GB: { country: 'GB', currency: 'GBP', language: 'en', excludeProduct: isKnife },
};

/** Canonical storefront origin for product <link>s (see .env.example). */
// `||` (not `??`) so an unset CI Variable — which arrives as '' — falls back too.
export const SITE_URL = process.env.SITE_URL || 'https://aydier.com';

/** Store/brand name shown in feed channel headers and used as brand fallback. */
export const STORE_NAME = 'Aydier Fine Cutlery';
export const BRAND_FALLBACK = 'Aydier';

/**
 * Google product category applied when a product has no Shopify taxonomy
 * category. Shopify's taxonomy is Google-aligned, so category.fullName is passed
 * through verbatim when present; this is only the fallback for uncategorized items.
 */
export const DEFAULT_GOOGLE_CATEGORY =
  'Home & Garden > Kitchen & Dining > Kitchen Tools & Utensils > Kitchen Knives';

/**
 * The feeds to generate. 8 files total: 6 per-market (one currency each, clean
 * to register as per-country feeds in GMC) and 2 global multi-market files
 * (all markets in one file). Register the per-market feeds OR the global one for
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
];
