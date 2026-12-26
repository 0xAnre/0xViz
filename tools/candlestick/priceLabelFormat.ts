import type { PriceFormatCustom } from 'lightweight-charts'

/**
 * Integer price labels for the BTC-perpetual candle price scale: a finite price
 * rounds to the nearest whole number with no decimal point and no grouping
 * separators (`48000.00` reads `48000`, `46751.40` reads `46751`); a non-finite
 * price reads `n/a`.
 *
 * Apply this as a per-series `priceFormat`, never as a chart-wide
 * `localization.priceFormatter`, so percentage, RSI and volume panes keep their
 * own formatting. `minMove` is intentionally absent: Lightweight Charts merges
 * the partial format into the series default (`minMove` 0.01), which drives tick
 * spacing, so tick positions, autoscale and scale margins stay unchanged while
 * only the rendered label text differs. Symbols with fractional ticks must
 * supply their own `priceFormat`.
 */
export function formatPriceLabelInteger(price: number): string {
  if (!Number.isFinite(price)) return 'n/a'
  return String(Math.round(price))
}

export const PRICE_LABEL_INTEGER_FORMAT = {
  type: 'custom',
  formatter: formatPriceLabelInteger,
} as const satisfies Partial<PriceFormatCustom>
