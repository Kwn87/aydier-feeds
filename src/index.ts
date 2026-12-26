import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FEEDS, LOCAL_CURRENCY_MARKETS, MARKETS } from './config';
import { fetchAllProducts } from './fetch-shopify';
import { buildGoogleFeed } from './generators/google';
import { buildMetaFeed } from './generators/meta';
import { buildOpenAiFeed } from './generators/openai';
import type { FeedItem } from './lib/xml';
import { validateFeed } from './validate';

// Minimal .env loader (no dependency). Reads KEY=VALUE lines from ./.env if
// present, without overriding vars already in the environment (CI wins).
function loadDotEnv(): void {
  const envPath = fileURLToPath(new URL('../.env', import.meta.url));
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

const OUT_DIR = fileURLToPath(new URL('../public/', import.meta.url));

async function main(): Promise<void> {
  loadDotEnv();

  const startedAt = Date.now();
  const products = await fetchAllProducts();
  const variantCount = products.reduce((sum, p) => sum + p.variants.length, 0);
  console.log(
    `Fetched ${products.length} active products (${variantCount} variants) from Shopify.`,
  );

  if (products.length === 0) {
    // A fetch that returns zero ACTIVE products is almost always a credential or
    // publication problem — fail loudly rather than deploy empty feeds.
    throw new Error('No active products returned — check credentials/scopes and product status.');
  }

  // public/ is gitignored and absent on a fresh CI checkout — ensure it exists.
  mkdirSync(OUT_DIR, { recursive: true });

  let totalIncomplete = 0;
  for (const feed of FEEDS) {
    let fileName = `${feed.id}.xml`;
    let content: string;
    let items: FeedItem[];
    if (feed.platform === 'openai') {
      fileName = `${feed.id}.csv`;
      ({ csv: content, items } = buildOpenAiFeed(products, feed));
    } else {
      ({ xml: content, items } =
        feed.platform === 'google' ? buildGoogleFeed(products, feed) : buildMetaFeed(products, feed));
    }

    // A local-currency feed whose market lost its currency in Shopify (or was
    // closed) would advertise a price the site no longer shows: skip that file.
    const localCurrency = LOCAL_CURRENCY_MARKETS[feed.markets[0] ?? ''];
    if (
      feed.markets.length === 1 &&
      localCurrency &&
      items.some((item) => !String(item.price ?? '').endsWith(` ${localCurrency}`))
    ) {
      console.log(`✗ ${fileName} — skipped: prices are not all in ${localCurrency}`);
      continue;
    }

    if (items.length === 0) {
      console.log(`✗ ${fileName} — skipped: no rows`);
      continue;
    }

    writeFileSync(join(OUT_DIR, fileName), content, 'utf8');

    const result = validateFeed(items, feed.platform);
    totalIncomplete += result.incomplete;
    const expected =
      products.reduce((sum, p) => sum + p.variants.length, 0) * feed.markets.length;

    const flag = result.incomplete > 0 ? `⚠ ${result.incomplete} incomplete` : 'ok';
    console.log(
      `✓ ${fileName} — ${result.total} rows (expected ~${expected}) — ${flag}`,
    );
    for (const sample of result.samples) console.log(`    ${sample}`);
  }

  const durationMs = Date.now() - startedAt;
  console.log(
    `\nDone: ${FEEDS.length} feeds, markets [${Object.keys(MARKETS).join(', ')}], ` +
      `${totalIncomplete} incomplete row(s), ${durationMs}ms.`,
  );
}

main().catch((error) => {
  console.error('Feed generation failed:', error);
  process.exit(1);
});
