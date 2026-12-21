import { BRAND_FALLBACK, MARKETS, OPENAI_SELLER_NAME, RETURN_POLICY, SITE_URL } from '../config';
import { stripHtml } from '../lib/html';
import type { FeedItem } from '../lib/xml';
import type { FeedConfig, Product, Variant } from '../types';
import { availability, formatMoney } from './catalog';

// ---------------------------------------------------------------------------
// OpenAI (ChatGPT) product feed: CSV, one row per variant, US/USD.
// Schema: https://developers.openai.com/commerce/specs/file-upload/products
// `item_id` is the Shopify variant id and must stay stable: do not switch to SKU.
// ---------------------------------------------------------------------------

const COLUMNS = [
  'item_id',
  'group_id',
  'listing_has_variations',
  'variant_dict',
  'title',
  'description',
  'url',
  'brand',
  'seller_name',
  'seller_url',
  'image_url',
  'additional_image_urls',
  'price',
  'sale_price',
  'availability',
  'condition',
  'product_category',
  'shipping_price',
  'accepts_returns',
  'return_deadline_in_days',
  'return_policy',
  'is_eligible_search',
  'target_countries',
  'store_country',
] as const;

function csvCell(value: FeedItem[string]): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function buildRow(product: Product, variant: Variant, country: string, currency: string): FeedItem {
  const hasVariants = product.variants.length > 1;
  const prices = variant.pricesByCountry[country];
  const selling = prices?.price ?? null;
  const compareAt = prices?.compareAtPrice ?? null;
  const onSale =
    selling !== null && compareAt !== null && Number(compareAt.amount) > Number(selling.amount);
  const regular = onSale ? compareAt : selling;

  // The storefront selects a variant from its option names, e.g. ?Size=Large.
  const url = new URL(`${SITE_URL}/products/${product.handle}`);
  if (hasVariants) {
    for (const option of variant.selectedOptions) url.searchParams.set(option.name, option.value);
  }

  const mainImage =
    variant.image?.url ?? product.featuredImage?.url ?? product.images[0]?.url ?? null;
  const otherImages = [...new Set(product.images.map((image) => image.url))]
    .filter((imageUrl) => imageUrl !== mainImage)
    .map((imageUrl) => imageUrl.replace(/,/g, '%2C'));

  const options = variant.selectedOptions.map((option) => option.value.trim()).join(', ');

  return {
    item_id: variant.id,
    group_id: hasVariants ? `P${product.id}` : null,
    listing_has_variations: hasVariants ? 'true' : null,
    variant_dict: hasVariants
      ? JSON.stringify(Object.fromEntries(variant.selectedOptions.map((o) => [o.name, o.value])))
      : null,
    title: hasVariants ? `${product.title} - ${options}` : product.title,
    description: (stripHtml(product.descriptionHtml) || product.title).slice(0, 5000),
    url: url.href,
    brand: product.vendor || BRAND_FALLBACK,
    seller_name: OPENAI_SELLER_NAME,
    seller_url: SITE_URL,
    image_url: mainImage,
    additional_image_urls: otherImages.join(','),
    price: regular ? formatMoney(regular) : null,
    sale_price: onSale && selling ? formatMoney(selling) : null,
    availability: availability(variant),
    condition: 'new',
    product_category: product.categoryFullName ?? product.productType,
    shipping_price: `0.00 ${currency}`, // free shipping storewide
    accepts_returns: 'true',
    return_deadline_in_days: String(RETURN_POLICY.days),
    return_policy: RETURN_POLICY.url,
    is_eligible_search: 'true',
    target_countries: country,
    store_country: 'US',
  };
}

export function buildOpenAiFeed(
  products: Product[],
  feed: FeedConfig,
): { csv: string; items: FeedItem[] } {
  // One market per file: a second one would repeat item ids.
  const market = MARKETS[feed.markets[0] ?? ''];
  if (!market || feed.markets.length !== 1) {
    throw new Error(`OpenAI feed "${feed.id}" must target exactly one market.`);
  }
  const items = products
    .filter((product) => !feed.filter || feed.filter(product))
    .flatMap((product) =>
      product.variants.map((v) => buildRow(product, v, market.country, market.currency)),
    );
  const lines = [COLUMNS.join(','), ...items.map((i) => COLUMNS.map((c) => csvCell(i[c])).join(','))];
  return { csv: `${lines.join('\n')}\n`, items };
}
