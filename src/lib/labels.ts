// Derives ad-campaign custom labels from a product's Shopify tags/title.
// These are internal segmentation labels (not shown to shoppers):
//   custom_label_0 → knife type (Santoku, Chef…) or "Set N" for knife sets
//   custom_label_1 → blade material (Damascus / Stainless Steel)

import type { Product } from '../types';

// Allowlist of type tags → canonical label value. An allowlist (rather than
// "first tag") keeps non-type tags (Kitchen Knife, Essentiels, Sky Blue…) out
// of the label, and folds the Essentiels "Chef's" vs Precision "Chef" split.
const KNIFE_TYPE_TAGS: Record<string, string> = {
  Santoku: 'Santoku',
  Nakiri: 'Nakiri',
  Kiritsuke: 'Kiritsuke',
  "Chef's": 'Chef',
  Chef: 'Chef',
  Boning: 'Boning',
  Bread: 'Bread',
  Paring: 'Paring',
  Slicing: 'Slicing',
  Utility: 'Utility',
  Cleaver: 'Cleaver',
};

const SET_TAG = 'Knife Set';
const DAMASCUS_TAG = 'Damascus';
const STAINLESS_TAG = 'Stainless Steel';

/** custom_label_0: "Set N" for a knife set, else the knife type, else null. */
export function customLabel0(product: Product): string | null {
  if (product.tags.includes(SET_TAG)) {
    const match = product.title.match(/(\d+)\s*-?\s*Piece/i);
    return match ? `Set ${match[1]}` : 'Set';
  }
  for (const tag of product.tags) {
    const value = KNIFE_TYPE_TAGS[tag];
    if (value) return value;
  }
  return null;
}

/** custom_label_1: blade material — "Damascus" or "Stainless Steel". */
export function customLabel1(product: Product): string | null {
  if (product.tags.includes(DAMASCUS_TAG)) return 'Damascus';
  if (product.tags.includes(STAINLESS_TAG)) return 'Stainless Steel';
  // Fallback to the title when tags are absent.
  if (/damascus/i.test(product.title)) return 'Damascus';
  if (/stainless steel/i.test(product.title)) return 'Stainless Steel';
  return null;
}
