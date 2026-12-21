import type { FeedItem } from './lib/xml';
import type { Platform } from './types';

// Required fields per platform. A row missing any of these is logged (not
// dropped) so the run surfaces incomplete products without failing the feed.
const REQUIRED_FIELDS: Record<Platform, string[]> = {
  google: [
    'id',
    'title',
    'description',
    'link',
    'image_link',
    'price',
    'availability',
    'condition',
    'brand',
  ],
  meta: [
    'id',
    'title',
    'description',
    'link',
    'image_link',
    'price',
    'availability',
    'condition',
    'brand',
  ],
  openai: [
    'item_id',
    'title',
    'description',
    'url',
    'brand',
    'seller_name',
    'image_url',
    'availability',
    'price',
  ],
};

export interface ValidationResult {
  total: number;
  incomplete: number;
  /** Up to 5 sample "<id>: missing a, b" strings for logging. */
  samples: string[];
}

function isEmpty(value: FeedItem[string]): boolean {
  return value === null || value === undefined || value === '';
}

export function validateFeed(items: FeedItem[], platform: Platform): ValidationResult {
  const required = REQUIRED_FIELDS[platform];
  const samples: string[] = [];
  let incomplete = 0;

  for (const item of items) {
    const missing = required.filter((key) => isEmpty(item[key]));
    if (missing.length > 0) {
      incomplete++;
      if (samples.length < 5) {
        const id = String(item.id ?? item.item_id ?? '?');
        samples.push(`${id}: missing ${missing.join(', ')}`);
      }
    }
  }

  return { total: items.length, incomplete, samples };
}
