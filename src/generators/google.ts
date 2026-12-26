import { STORE_NAME, SITE_URL } from '../config';
import { serializeXml, type FeedItem } from '../lib/xml';
import type { FeedConfig, Product } from '../types';
import { GOOGLE_FIELDS, assembleItems, feedScope } from './catalog';

// Builds a Google Merchant Center feed (RSS 2.0 + g: namespace) for one config.
export function buildGoogleFeed(
  products: Product[],
  feed: FeedConfig,
): { xml: string; items: FeedItem[] } {
  const items = assembleItems(products, feed);
  const scope = feedScope(feed);
  const language = feed.language ?? 'en';
  const xml = serializeXml({
    title: `${STORE_NAME} (${scope} / ${language})`,
    link: SITE_URL,
    description: `${STORE_NAME} product feed for Google — ${scope} / ${language}`,
    fields: GOOGLE_FIELDS,
    items,
  });
  return { xml, items };
}
