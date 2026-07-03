import { STORE_NAME, SITE_URL } from '../config';
import { serializeXml, type FeedItem } from '../lib/xml';
import type { FeedConfig, Product } from '../types';
import { META_FIELDS, assembleItems, feedScope } from './catalog';

// Builds a Meta (Facebook/Instagram) Commerce Manager feed. Meta accepts the
// same RSS 2.0 + g: namespace format; it omits Google-only fields and, for a
// multi-market file, ids are suffixed per country (handled in buildFeedItem).
export function buildMetaFeed(
  products: Product[],
  feed: FeedConfig,
): { xml: string; items: FeedItem[] } {
  const items = assembleItems(products, feed);
  const scope = feedScope(feed);
  const xml = serializeXml({
    title: `${STORE_NAME} (${scope} / en)`,
    link: SITE_URL,
    description: `${STORE_NAME} product feed for Meta — ${scope} / en`,
    fields: META_FIELDS,
    items,
  });
  return { xml, items };
}
