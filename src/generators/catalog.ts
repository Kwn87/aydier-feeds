import { BRAND_FALLBACK, MARKETS, SITE_URL } from '../config';
import { googleProductCategory } from '../lib/category';
import { stripHtml } from '../lib/html';
import { customLabel0, customLabel1 } from '../lib/labels';
import type { FeedField, FeedItem } from '../lib/xml';
import type { FeedConfig, Market, MoneyAmount, Platform, Product, Variant } from '../types';

// ---------------------------------------------------------------------------
// Field catalogs — one list per platform. Order matters for serialization.
// Google carries several fields Meta omits (feed_label, content_language,
// identifier_exists, shipping, shipping_weight). Both are RSS 2.0 + g: namespace.
// ---------------------------------------------------------------------------

export const GOOGLE_FIELDS: FeedField[] = [
  { key: 'id', outputPath: 'g:id' },
  { key: 'item_group_id', outputPath: 'g:item_group_id' },
  { key: 'title', outputPath: 'title' },
  { key: 'description', outputPath: 'description' },
  { key: 'link', outputPath: 'link' },
  { key: 'image_link', outputPath: 'g:image_link' },
  { key: 'additional_image_link', outputPath: 'g:additional_image_link' },
  { key: 'price', outputPath: 'g:price' },
  { key: 'sale_price', outputPath: 'g:sale_price' },
  { key: 'availability', outputPath: 'g:availability' },
  { key: 'condition', outputPath: 'g:condition' },
  { key: 'brand', outputPath: 'g:brand' },
  { key: 'gtin', outputPath: 'g:gtin' },
  { key: 'identifier_exists', outputPath: 'g:identifier_exists' },
  { key: 'google_product_category', outputPath: 'g:google_product_category' },
  { key: 'product_type', outputPath: 'g:product_type' },
  { key: 'custom_label_0', outputPath: 'g:custom_label_0' },
  { key: 'custom_label_1', outputPath: 'g:custom_label_1' },
  { key: 'shipping_weight', outputPath: 'g:shipping_weight' },
  { key: 'feed_label', outputPath: 'g:feed_label' },
  { key: 'content_language', outputPath: 'g:content_language' },
];

export const META_FIELDS: FeedField[] = [
  { key: 'id', outputPath: 'g:id' },
  { key: 'item_group_id', outputPath: 'g:item_group_id' },
  { key: 'title', outputPath: 'title' },
  { key: 'description', outputPath: 'description' },
  { key: 'link', outputPath: 'link' },
  { key: 'image_link', outputPath: 'g:image_link' },
  { key: 'additional_image_link', outputPath: 'g:additional_image_link' },
  { key: 'price', outputPath: 'g:price' },
  { key: 'sale_price', outputPath: 'g:sale_price' },
  { key: 'availability', outputPath: 'g:availability' },
  { key: 'condition', outputPath: 'g:condition' },
  { key: 'brand', outputPath: 'g:brand' },
  { key: 'gtin', outputPath: 'g:gtin' },
  { key: 'google_product_category', outputPath: 'g:google_product_category' },
  { key: 'product_type', outputPath: 'g:product_type' },
  { key: 'custom_label_0', outputPath: 'g:custom_label_0' },
  { key: 'custom_label_1', outputPath: 'g:custom_label_1' },
];

// The Shopify default single-option axis ("Title" = "Default Title"/"Default")
// is not a real variant differentiator — skip it for titles and item_group_id.
const DEFAULT_OPTION_NAMES = new Set(['Title']);

function numericId(gid: string): string {
  return gid.split('/').pop() ?? gid;
}

/** A product has real variants only if it has >1 variant or a non-default axis. */
export function hasRealVariants(product: Product): boolean {
  if (product.variants.length > 1) return true;
  const opts = product.variants[0]?.selectedOptions ?? [];
  return !(opts.length === 1 && opts[0] !== undefined && DEFAULT_OPTION_NAMES.has(opts[0].name));
}

function variantDetail(variant: Variant): string {
  return variant.selectedOptions
    .filter((o) => !DEFAULT_OPTION_NAMES.has(o.name))
    .map((o) => o.value.trim())
    .filter((v) => v.length > 0)
    .join(' / ');
}

// ISO 4217 currencies without a minor unit: written without decimals.
const ZERO_DECIMAL = new Set(['CLP', 'JPY', 'PYG', 'UGX', 'VND', 'XAF', 'XOF']);

export function formatMoney(money: MoneyAmount): string {
  if (ZERO_DECIMAL.has(money.currencyCode)) {
    return `${Number(money.amount).toFixed(0)} ${money.currencyCode}`;
  }
  // Google/Meta expect "<amount> <currency>", e.g. "49.99 USD". Shopify returns
  // amounts like "72.0" for CAD → toFixed(2) normalizes to "72.00".
  return `${Number(money.amount).toFixed(2)} ${money.currencyCode}`;
}

export function availability(variant: Variant): string {
  if (!variant.tracked) return 'in_stock';
  if (variant.inventoryPolicy === 'CONTINUE') return 'in_stock';
  return (variant.inventoryQuantity ?? 0) > 0 ? 'in_stock' : 'out_of_stock';
}

function productLink(
  product: Product,
  variant: Variant,
  market: Market,
  multiVariant: boolean,
): string {
  const params = new URLSearchParams();
  if (multiVariant) params.set('variant', variant.id);
  // ?currency= matches the storefront's locale resolver so the landing page shows
  // the same currency (and therefore the same price) the feed advertises.
  params.set('currency', market.currency);
  const prefix = market.language === 'en' ? '' : `/${market.language}`;
  return `${SITE_URL}${prefix}/products/${product.handle}?${params.toString()}`;
}

// The variant's own image (e.g. a size visual) leads the additional images, so
// it stays attached to its row without becoming the main image.
function additionalImages(
  product: Product,
  primaryUrl: string | null,
  variantUrl: string | null,
): string[] | null {
  const urls = [variantUrl, ...product.images.map((image) => image.url)].filter(
    (url): url is string => Boolean(url) && url !== primaryUrl,
  );
  const rest = [...new Set(urls)].slice(0, 9); // Meta hard-caps additional images at 9.
  return rest.length > 0 ? rest : null;
}

interface BuildContext {
  multiVariant: boolean;
  multiMarket: boolean;
  platform: Platform;
}

// Builds one feed row for a (product, variant, market). Computes every possible
// field; each generator's field list decides what actually gets serialized.
export function buildFeedItem(
  product: Product,
  variant: Variant,
  market: Market,
  ctx: BuildContext,
): FeedItem {
  const marketPrice = variant.pricesByCountry[market.country];
  const regular = marketPrice?.price ?? null;
  const compareAt = marketPrice?.compareAtPrice ?? null;
  // Google convention: g:price is the higher "regular" price and g:sale_price the
  // actual selling price, emitted only when a strike-through (compareAt) exists.
  const onSale =
    compareAt !== null && regular !== null && Number(compareAt.amount) > Number(regular.amount);
  const displayPrice = onSale ? compareAt : regular;
  const salePrice = onSale ? regular : null;

  const baseId = variant.sku && variant.sku.length > 0 ? variant.sku : variant.id;
  // Meta requires a globally-unique id, so a multi-market Meta file suffixes the
  // country. Google keeps a stable id and disambiguates markets via g:feed_label.
  const id =
    ctx.multiMarket && ctx.platform === 'meta' ? `${baseId}_${market.country}` : baseId;

  const detail = ctx.multiVariant ? variantDetail(variant) : '';
  // Main image = the product's featured studio photo, never the variant image:
  // variant images can be size visuals with dimensions written on them, and
  // Google rejects text overlays on the main image (image_link).
  const primary = product.featuredImage ?? product.images[0] ?? variant.image ?? null;

  const item: FeedItem = {};
  item.id = id;
  if (ctx.multiVariant) item.item_group_id = numericId(product.gid);
  item.title = detail ? `${product.title} - ${detail}` : product.title;
  item.description = stripHtml(product.descriptionHtml) || product.title;
  item.link = productLink(product, variant, market, ctx.multiVariant);
  if (primary) item.image_link = primary.url;
  item.additional_image_link = additionalImages(
    product,
    primary?.url ?? null,
    variant.image?.url ?? null,
  );
  if (displayPrice) item.price = formatMoney(displayPrice);
  if (salePrice) item.sale_price = formatMoney(salePrice);
  item.availability = availability(variant);
  item.condition = 'new';
  item.brand = product.vendor && product.vendor.length > 0 ? product.vendor : BRAND_FALLBACK;
  if (variant.barcode) item.gtin = variant.barcode;
  item.identifier_exists = variant.barcode ? 'yes' : 'no';
  item.google_product_category = googleProductCategory(product.categoryFullName);
  if (product.productType) item.product_type = product.productType;
  const label0 = customLabel0(product);
  if (label0) item.custom_label_0 = label0;
  const label1 = customLabel1(product);
  if (label1) item.custom_label_1 = label1;
  if (variant.weightGrams) item.shipping_weight = `${variant.weightGrams} g`;
  item.feed_label = market.country;
  item.content_language = market.language;
  return item;
}

// The product with its texts in `language`, or null when it is not translated.
// Custom labels derive from tags, which are not translated, so they stay stable.
function translate(product: Product, language: string): Product | null {
  const texts = product.translations[language];
  if (!texts) return null;
  return {
    ...product,
    title: texts.title,
    descriptionHtml: texts.descriptionHtml,
    productType: texts.productType,
    variants: product.variants.map((v) => ({
      ...v,
      // Keep the original axis names: Shopify also translates its hidden default
      // option ("Title: Default"), which must stay recognizable as such.
      selectedOptions: v.selectedOptions.map((option, i) =>
        DEFAULT_OPTION_NAMES.has(option.name)
          ? option
          : { ...option, value: texts.optionsByVariant[v.gid]?.[i]?.value ?? option.value },
      ),
    })),
  };
}

// Expands products into feed rows: one per (product × variant × market), honoring
// the feed's optional exclusion filter.
export function assembleItems(products: Product[], feed: FeedConfig): FeedItem[] {
  const markets = feed.markets
    .map((key) => MARKETS[key])
    .filter((m): m is Market => Boolean(m))
    .map((m) => (feed.language ? { ...m, language: feed.language } : m));
  const multiMarket = markets.length > 1;
  const items: FeedItem[] = [];

  for (const source of products) {
    if (feed.filter && !feed.filter(source)) continue;
    const product = feed.language ? translate(source, feed.language) : source;
    if (!product) continue;
    const multiVariant = hasRealVariants(product);
    for (const variant of product.variants) {
      for (const market of markets) {
        items.push(
          buildFeedItem(product, variant, market, {
            multiVariant,
            multiMarket,
            platform: feed.platform,
          }),
        );
      }
    }
  }
  return items;
}

/** Human-readable market scope for the RSS channel header. */
export function feedScope(feed: FeedConfig): string {
  return feed.markets.length > 1 ? `multi (${feed.markets.join(',')})` : (feed.markets[0] ?? '??');
}
