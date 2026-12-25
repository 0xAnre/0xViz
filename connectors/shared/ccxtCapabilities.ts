import type { DataCapability, DataType } from '../../contracts/index.ts'

/** CCXT `has` flags: true or a non-'false' string such as 'emulated' declares support. */
export type CcxtFeatureFlags = Readonly<Record<string, boolean | string | undefined>>
/** Minimal CCXT exchange surface probed for one capability. */
export interface CcxtCapabilitySurface { readonly has?: CcxtFeatureFlags; readonly [method: string]: unknown }
/** How a shared DataType maps onto CCXT feature flags and required exchange methods. */
export interface CcxtCapabilityRequirement { readonly dataType: DataType; readonly feature: string; readonly methods: readonly string[] }
/** CCXT First plan: native fallback only for an unsupported capability with a documented reason. */
export type CapabilityPlan =
  | { readonly mode: 'ccxt'; readonly dataType: DataType; readonly feature: string; readonly methods: readonly string[] }
  | { readonly mode: 'native-fallback'; readonly dataType: DataType; readonly reason: string }

/** True when CCXT declares the feature and the exchange exposes every required method. */
export function isCcxtCapabilitySupported(exchange: CcxtCapabilitySurface, requirement: CcxtCapabilityRequirement): boolean {
  const flag = exchange.has?.[requirement.feature]
  const declared = flag === true || (typeof flag === 'string' && flag.trim() !== '' && flag.trim() !== 'false')
  return declared && requirement.methods.every((method) => typeof exchange[method] === 'function')
}

/** Declares capabilities with instruments de-duplicated per data type, frozen for safe sharing. */
export function declareDataCapabilities(entries: readonly DataCapability[]): readonly DataCapability[] {
  const byType = new Map<DataType, string[]>()
  for (const { dataType, instruments } of entries) {
    const merged = byType.get(dataType) ?? []
    for (const instrument of instruments) if (!merged.includes(instrument)) merged.push(instrument)
    byType.set(dataType, merged)
  }
  return Object.freeze([...byType].map(([dataType, instruments]) =>
    Object.freeze({ dataType, instruments: Object.freeze([...instruments]) })))
}

/** Supported capabilities always use CCXT; unsupported ones require a non-empty fallback reason. */
export function planCapabilityStrategy(
  exchange: CcxtCapabilitySurface, requirement: CcxtCapabilityRequirement, nativeFallbackReason?: string,
): CapabilityPlan {
  if (isCcxtCapabilitySupported(exchange, requirement)) {
    return { mode: 'ccxt', dataType: requirement.dataType, feature: requirement.feature, methods: [...requirement.methods] }
  }
  const reason = nativeFallbackReason?.trim()
  if (!reason) throw new Error(`CCXT does not support ${requirement.dataType} (${requirement.feature}); native fallback requires a documented reason.`)
  return { mode: 'native-fallback', dataType: requirement.dataType, reason }
}
