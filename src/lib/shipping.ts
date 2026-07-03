import type { FeedNestedValue } from './xml';

// Standard free-shipping policy surfaced in <g:shipping>. Mirrors the reference
// project's MERCHANT_SHIPPING_POLICY. Adjust to match Aydier's real policy.
export const SHIPPING_POLICY = {
  service: 'Standard',
  /** Free shipping. */
  price: '0.00',
  minHandlingDays: 1,
  maxHandlingDays: 3,
  minTransitDays: 7,
  maxTransitDays: 14,
} as const;

// Builds the nested <g:shipping> element for one market. Google reads the
// per-country shipping cost + handling/transit windows from these children.
export function buildShipping(country: string, currency: string): FeedNestedValue {
  return {
    children: [
      { outputPath: 'g:country', value: country },
      { outputPath: 'g:service', value: SHIPPING_POLICY.service },
      { outputPath: 'g:price', value: `${SHIPPING_POLICY.price} ${currency}` },
      { outputPath: 'g:min_handling_time', value: String(SHIPPING_POLICY.minHandlingDays) },
      { outputPath: 'g:max_handling_time', value: String(SHIPPING_POLICY.maxHandlingDays) },
      { outputPath: 'g:min_transit_time', value: String(SHIPPING_POLICY.minTransitDays) },
      { outputPath: 'g:max_transit_time', value: String(SHIPPING_POLICY.maxTransitDays) },
    ],
  };
}
