// Shared domain types. `fetch-shopify.ts` normalizes the raw Admin API response
// into these flat shapes so generators never touch GraphQL structures.

export type Platform = 'google' | 'meta';

/** A target market: one country + its presentment currency + content language. */
export interface Market {
  /** ISO 3166-1 alpha-2, e.g. 'US'. */
  country: string;
  /** ISO 4217, e.g. 'USD'. */
  currency: string;
  /** Content language for title/description, e.g. 'en'. */
  language: string;
  /**
   * Products that must never be listed in this market (legal or shipping
   * restriction), e.g. knives in the UK. Omitted = every product is listed.
   */
  excludeProduct?: (product: Product) => boolean;
}

/**
 * One output feed. `markets` length 1 → single-currency file; length >1 → a
 * multi-market file (one row per market with per-row g:feed_label + currency).
 */
export interface FeedConfig {
  /** Output filename (without .xml) and feed slug, e.g. 'google-us'. */
  id: string;
  platform: Platform;
  /** Keys into MARKETS. */
  markets: string[];
  /** Optional exclusion predicate — return false to drop a product from this feed. */
  filter?: (product: Product) => boolean;
}

export interface MoneyAmount {
  amount: string;
  currencyCode: string;
}

/** A variant's presentment price in one market (from Shopify contextualPricing). */
export interface MarketPrice {
  price: MoneyAmount | null;
  compareAtPrice: MoneyAmount | null;
}

export interface Image {
  url: string;
  altText: string | null;
}

export interface Variant {
  /** Numeric id, extracted from the gid. */
  id: string;
  gid: string;
  title: string;
  sku: string | null;
  barcode: string | null;
  inventoryQuantity: number | null;
  /** 'DENY' | 'CONTINUE'. */
  inventoryPolicy: string;
  tracked: boolean;
  /** Normalized to grams; null when unset/zero. */
  weightGrams: number | null;
  image: Image | null;
  selectedOptions: Array<{ name: string; value: string }>;
  /** Presentment prices keyed by market country code (e.g. 'US', 'CA', 'GB'). */
  pricesByCountry: Record<string, MarketPrice>;
}

export interface Product {
  id: string;
  gid: string;
  title: string;
  handle: string;
  descriptionHtml: string;
  productType: string | null;
  /** Shopify product tags (used to derive knife type, set, and material labels). */
  tags: string[];
  vendor: string | null;
  status: string;
  /** Shopify taxonomy category full path (Google-aligned), or null. */
  categoryFullName: string | null;
  featuredImage: Image | null;
  images: Image[];
  variants: Variant[];
}
