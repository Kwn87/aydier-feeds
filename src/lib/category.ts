// Normalizes a Shopify taxonomy path into a valid Google product category.

import { DEFAULT_GOOGLE_CATEGORY } from '../config';

/**
 * Google's taxonomy has no node below "Kitchen Knives" (id 665). Shopify appends
 * finer leaves (Santoku Knives, Knife Sets, Cleavers…) that GMC can't match and will
 * silently reclassify — sometimes into "Hunting & Survival Knives". Cap the Kitchen
 * Knives subtree at the Google-valid leaf; pass anything else through unchanged.
 */
export function googleProductCategory(categoryFullName: string | null): string {
  const cat = categoryFullName ?? DEFAULT_GOOGLE_CATEGORY;
  if (cat.startsWith(`${DEFAULT_GOOGLE_CATEGORY} >`)) return DEFAULT_GOOGLE_CATEGORY;
  return cat;
}
