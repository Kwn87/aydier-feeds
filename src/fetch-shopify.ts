import { FEEDS, MARKETS } from './config';
import type { Image, MarketPrice, MoneyAmount, Product, Variant } from './types';

// ---------------------------------------------------------------------------
// Shopify Admin API — fetch all ACTIVE products once, with full pagination and
// per-market presentment pricing (contextualPricing). Normalizes the raw
// response into the flat Product/Variant shapes the generators consume.
// ---------------------------------------------------------------------------

// `||` (not `??`) so an unset CI Variable — which arrives as '' — falls back too.
const API_VERSION = process.env.SHOPIFY_API_VERSION || '2025-10';
const PAGE_SIZE = 40; // products per page — conservative to stay under query cost.
// Prices are fetched apart from the products, a few markets at a time: one query
// carrying every market would exceed Shopify's per-query cost limit.
const PRICE_PAGE_SIZE = 100;
const PRICE_MARKETS_PER_QUERY = 5;

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.trim().length === 0) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

// One contextualPricing alias per market, generated from MARKETS so adding a
// market never requires touching this query. The alias is prefixed because some
// country codes are awkward as bare field names (e.g. 'id' for Indonesia).
function priceAlias(country: string): string {
  return `price_${country}`;
}

function buildPricesQuery(countries: string[]): string {
  const aliases = countries
    .map(
      (country) => `      ${priceAlias(country)}: contextualPricing(context: { country: ${country} }) {
        price { amount currencyCode }
        compareAtPrice { amount currencyCode }
      }`,
    )
    .join('\n');
  return `
query Prices($cursor: String) {
  productVariants(first: ${PRICE_PAGE_SIZE}, after: $cursor, query: "product_status:active") {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
${aliases}
    }
  }
}`;
}

function buildProductsQuery(): string {
  return `
query Products($cursor: String) {
  products(first: ${PAGE_SIZE}, after: $cursor, query: "status:active") {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      title
      handle
      descriptionHtml
      productType
      tags
      vendor
      status
      category { fullName }
      featuredImage { url altText }
      images(first: 10) { nodes { url altText } }
      variants(first: 100) {
        nodes {
          id
          title
          sku
          barcode
          inventoryQuantity
          inventoryPolicy
          inventoryItem { tracked measurement { weight { value unit } } }
          image { url altText }
          selectedOptions { name value }
          price
          compareAtPrice
        }
      }
    }
  }
}`;
}

// ---- Raw response shapes (only what we read) ------------------------------

interface RawMoney {
  amount: string;
  currencyCode: string;
}
interface RawContextualPrice {
  price: RawMoney | null;
  compareAtPrice: RawMoney | null;
}
interface RawImage {
  url: string;
  altText: string | null;
}
interface RawVariant {
  id: string;
  title: string;
  sku: string | null;
  barcode: string | null;
  inventoryQuantity: number | null;
  inventoryPolicy: string;
  inventoryItem: {
    tracked: boolean;
    measurement: { weight: { value: number; unit: string } | null } | null;
  } | null;
  image: RawImage | null;
  selectedOptions: Array<{ name: string; value: string }>;
  price: string | null;
  compareAtPrice: string | null;
}
interface RawProduct {
  id: string;
  title: string;
  handle: string;
  descriptionHtml: string | null;
  productType: string | null;
  tags: string[];
  vendor: string | null;
  status: string;
  category: { fullName: string | null } | null;
  featuredImage: RawImage | null;
  images: { nodes: RawImage[] };
  variants: { nodes: RawVariant[] };
}
interface PageInfo {
  hasNextPage: boolean;
  endCursor: string | null;
}
interface ProductsData {
  products: { pageInfo: PageInfo; nodes: RawProduct[] };
}
interface PricesData {
  productVariants: {
    pageInfo: PageInfo;
    // `id` plus one contextualPricing alias per requested market.
    nodes: Array<{ id: string; [marketAlias: string]: unknown }>;
  };
}
interface GraphQlResponse<T> {
  data?: T;
  errors?: Array<{ message: string; extensions?: { code?: string } }>;
}

// ---- Normalization --------------------------------------------------------

function numericId(gid: string): string {
  return gid.split('/').pop() ?? gid;
}

function toGrams(weight: { value: number; unit: string } | null | undefined): number | null {
  if (!weight || !weight.value || weight.value <= 0) return null;
  switch (weight.unit) {
    case 'GRAMS':
      return Math.round(weight.value);
    case 'KILOGRAMS':
      return Math.round(weight.value * 1000);
    case 'POUNDS':
      return Math.round(weight.value * 453.592);
    case 'OUNCES':
      return Math.round(weight.value * 28.3495);
    default:
      return null;
  }
}

function toMoney(raw: RawMoney | null): MoneyAmount | null {
  if (!raw || raw.amount === null || raw.amount === undefined) return null;
  return { amount: raw.amount, currencyCode: raw.currencyCode };
}

function normalizeVariant(raw: RawVariant): Variant {
  return {
    id: numericId(raw.id),
    gid: raw.id,
    title: raw.title,
    sku: raw.sku,
    barcode: raw.barcode,
    inventoryQuantity: raw.inventoryQuantity,
    inventoryPolicy: raw.inventoryPolicy,
    tracked: raw.inventoryItem?.tracked ?? false,
    weightGrams: toGrams(raw.inventoryItem?.measurement?.weight),
    image: raw.image ? { url: raw.image.url, altText: raw.image.altText } : null,
    selectedOptions: raw.selectedOptions ?? [],
    pricesByCountry: {}, // filled by fetchPrices
  };
}

function normalizeProduct(raw: RawProduct): Product {
  const images: Image[] = (raw.images?.nodes ?? []).map((i) => ({ url: i.url, altText: i.altText }));
  return {
    id: numericId(raw.id),
    gid: raw.id,
    title: raw.title,
    handle: raw.handle,
    descriptionHtml: raw.descriptionHtml ?? '',
    productType: raw.productType,
    tags: raw.tags ?? [],
    vendor: raw.vendor,
    status: raw.status,
    categoryFullName: raw.category?.fullName ?? null,
    featuredImage: raw.featuredImage
      ? { url: raw.featuredImage.url, altText: raw.featuredImage.altText }
      : null,
    images,
    variants: (raw.variants?.nodes ?? []).map(normalizeVariant),
    translations: {}, // filled by fetchTranslations
  };
}

// ---- Transport ------------------------------------------------------------

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function runQuery<T>(
  endpoint: string,
  auth: Record<string, string>,
  query: string,
  cursor: string | null,
): Promise<T> {
  const maxAttempts = 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...auth,
      },
      body: JSON.stringify({ query, variables: { cursor } }),
    });

    // 429 / 5xx → back off and retry.
    if (response.status === 429 || response.status >= 500) {
      if (attempt === maxAttempts) {
        throw new Error(`Shopify API HTTP ${response.status} after ${maxAttempts} attempts`);
      }
      await sleep(attempt * 2000);
      continue;
    }
    if (!response.ok) {
      throw new Error(`Shopify API HTTP ${response.status}: ${await response.text()}`);
    }

    const json = (await response.json()) as GraphQlResponse<T>;
    const throttled = json.errors?.some((e) => e.extensions?.code === 'THROTTLED');
    if (throttled) {
      if (attempt === maxAttempts) {
        throw new Error('Shopify API throttled after max retries');
      }
      await sleep(attempt * 2000);
      continue;
    }
    if (json.errors && json.errors.length > 0) {
      throw new Error(`Shopify GraphQL errors: ${json.errors.map((e) => e.message).join('; ')}`);
    }
    if (!json.data) {
      throw new Error('Shopify API returned no data');
    }
    return json.data;
  }
  throw new Error('Unreachable: exhausted retry loop');
}

// Resolve an Admin API access token. Prefers a static token (legacy admin custom
// apps, or a manual override); otherwise runs the client credentials grant with a
// Dev Dashboard app's client id + secret. Dev Dashboard tokens live only 24h, so a
// fresh one is minted at the start of every run.
async function getAccessToken(domain: string): Promise<string> {
  const staticToken = process.env.SHOPIFY_ADMIN_ACCESS_TOKEN?.trim();
  if (staticToken) return staticToken;

  const clientId = requiredEnv('SHOPIFY_CLIENT_ID');
  const clientSecret = requiredEnv('SHOPIFY_CLIENT_SECRET');
  const response = await fetch(`https://${domain}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });
  if (!response.ok) {
    throw new Error(
      `Client credentials grant failed (HTTP ${response.status}): ${await response.text()}\n` +
        'Ensure the Dev Dashboard app is installed on this store and that the app and store ' +
        'are in the same organization (otherwise Shopify returns shop_not_permitted).',
    );
  }
  const json = (await response.json()) as { access_token?: string };
  if (!json.access_token) {
    throw new Error(`Client credentials grant returned no access_token: ${JSON.stringify(json)}`);
  }
  return json.access_token;
}

// Fill `pricesByCountry` on every variant, a few markets per query.
async function fetchPrices(endpoint: string, token: string, products: Product[]): Promise<void> {
  const variants = new Map(products.flatMap((p) => p.variants).map((v) => [v.gid, v]));
  const countries = Object.values(MARKETS).map((market) => market.country);

  for (let i = 0; i < countries.length; i += PRICE_MARKETS_PER_QUERY) {
    const batch = countries.slice(i, i + PRICE_MARKETS_PER_QUERY);
    const query = buildPricesQuery(batch);
    let cursor: string | null = null;
    let hasNext = true;
    while (hasNext) {
      const data: PricesData = await runQuery<PricesData>(endpoint, { 'X-Shopify-Access-Token': token }, query, cursor);
      for (const node of data.productVariants.nodes) {
        const variant = variants.get(node.id);
        if (!variant) continue;
        for (const country of batch) {
          const ctx = node[priceAlias(country)] as RawContextualPrice | null | undefined;
          variant.pricesByCountry[country] = {
            price: toMoney(ctx?.price ?? null),
            compareAtPrice: toMoney(ctx?.compareAtPrice ?? null),
          };
        }
      }
      ({ hasNextPage: hasNext, endCursor: cursor } = data.productVariants.pageInfo);
      await sleep(300); // gentle pacing between pages
    }
  }
}

interface TranslationsData {
  products: {
    pageInfo: PageInfo;
    nodes: Array<{
      id: string;
      title: string;
      descriptionHtml: string;
      productType: string | null;
      variants: { nodes: Array<{ id: string; selectedOptions: Variant['selectedOptions'] }> };
    }>;
  };
}

// Fill `translations` for one language. Read from the Storefront API with the
// site's public token: it returns exactly the texts the site shows, and the Admin
// app has no translations scope. A text identical to the English one means the
// product is not translated, so it is left out.
async function fetchTranslations(
  domain: string,
  language: string,
  products: Product[],
): Promise<void> {
  const auth = {
    'X-Shopify-Storefront-Access-Token': requiredEnv('SHOPIFY_STOREFRONT_PUBLIC_TOKEN'),
  };
  const byGid = new Map(products.map((p) => [p.gid, p]));
  const query = `
query Translations($cursor: String) @inContext(language: ${language.toUpperCase()}) {
  products(first: 50, after: $cursor) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      title
      descriptionHtml
      productType
      variants(first: 100) { nodes { id selectedOptions { name value } } }
    }
  }
}`;
  const endpoint = `https://${domain}/api/${API_VERSION}/graphql.json`;
  let cursor: string | null = null;
  let hasNext = true;
  while (hasNext) {
    const data: TranslationsData = await runQuery<TranslationsData>(endpoint, auth, query, cursor);
    for (const node of data.products.nodes) {
      const product = byGid.get(node.id);
      if (!product || node.title === product.title) continue;
      product.translations[language] = {
        title: node.title,
        descriptionHtml: node.descriptionHtml,
        productType: node.productType,
        optionsByVariant: Object.fromEntries(
          node.variants.nodes.map((v) => [v.id, v.selectedOptions]),
        ),
      };
    }
    ({ hasNextPage: hasNext, endCursor: cursor } = data.products.pageInfo);
    await sleep(300);
  }
}

/** Fetch every ACTIVE product with per-market presentment pricing. */
export async function fetchAllProducts(): Promise<Product[]> {
  const domain = requiredEnv('SHOPIFY_STORE_DOMAIN').replace(/^https?:\/\//, '');
  const token = await getAccessToken(domain);
  const endpoint = `https://${domain}/admin/api/${API_VERSION}/graphql.json`;
  const query = buildProductsQuery();

  const products: Product[] = [];
  let cursor: string | null = null;
  let hasNext = true;

  while (hasNext) {
    const data: ProductsData = await runQuery<ProductsData>(endpoint, { 'X-Shopify-Access-Token': token }, query, cursor);
    const page = data.products;
    for (const node of page.nodes) {
      products.push(normalizeProduct(node));
    }
    hasNext = page.pageInfo.hasNextPage;
    cursor = page.pageInfo.endCursor;
    if (hasNext) await sleep(500); // gentle pacing between pages
  }

  await fetchPrices(endpoint, token, products);
  for (const language of new Set(FEEDS.flatMap((feed) => feed.language ?? []))) {
    try {
      await fetchTranslations(domain, language, products);
    } catch (error) {
      // Translated feeds are an add-on: never take the main feeds down with them.
      console.log(`✗ translations '${language}' unavailable: ${String(error)}`);
      for (const product of products) delete product.translations[language];
    }
  }
  return products;
}
