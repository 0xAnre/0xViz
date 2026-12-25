import type { ModuleRequirement } from '@/workspace/validation/validator'
/**
 * DEV-only sample requirements for previewing warnings before workspace wiring
 * supplies real ones. Reachable only with `?compatibilityPreview=demo`; the
 * production build strips this branch. Preset and catalog fixtures mirror the
 * docs/extensions widget template and installed catalog metadata, validated by
 * the canonical validator through the Container warning surface.
 */
export function devPreviewRequirements(title: string, search: string): readonly ModuleRequirement[] | undefined {
  if (new URLSearchParams(search).get('compatibilityPreview') !== 'demo') return undefined
  const name = title.toLowerCase()
  if (name.includes('preset compatible')) {
    return [
      { id: 'kpi-card', version: '^0.1.0', capabilities: ['trades:BTCUSDT'] },
      { id: 'binance-usdm', version: '^0.1.0' },
    ]
  }
  if (name.includes('preset')) {
    return [
      { id: 'kpi-card', version: '^0.1.0', capabilities: ['trades:BTCUSDT'] },
      { id: 'binance-usdm', version: '^0.1.0' },
      { id: 'volume-profile', name: 'Volume Profile', acquisitionUrl: 'https://example.com/modules/volume-profile' },
      { id: 'candlestick-chart', version: '^0.2.0' },
    ]
  }
  if (name.includes('catalog')) return [{ id: 'candlestick-chart', version: '^0.2.0' }]
  if (name.includes('multiple')) return [
    { id: 'binance-usdm', version: '^0.1.0', capabilities: ['trades:BTCUSDT'] },
    { id: 'volume-profile', name: 'Volume Profile', acquisitionUrl: 'https://example.com/modules/volume-profile' },
    { id: 'kpi-card', version: '0.2.0' },
  ]
  if (name.includes('missing')) {
    return [{ id: 'volume-profile', name: 'Volume Profile', acquisitionUrl: 'https://example.com/modules/volume-profile' }]
  }
  if (name.includes('version')) return [{ id: 'kpi-card', version: '^0.2.0' }]
  if (name.includes('capability')) return [{ id: 'kpi-card', capabilities: ['trades:ETHUSDT'] }]
  if (name.includes('compatible')) return [{ id: 'kpi-card', version: '^0.1.0', capabilities: ['trades:BTCUSDT'] }, { id: 'binance-usdm', version: '0.1.0' }]
  return undefined
}
