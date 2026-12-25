/**
 * Price Levels Data contract for current liquidation, stop-loss and take-profit levels.
 * Units: timestamps UTC ms; price quote currency per base unit (USDT per BTC); quantity base units (BTC).
 */
/** Profile supported by a Price Levels source. */
export type PriceLevelProfile = 'liquidation' | 'stop-loss' | 'take-profit'
/** Position side a level applies to: open-position side for liquidations, or the side a trigger order would close. */
export type PriceLevelSide = 'long' | 'short'
/** One current level: source time, identity, profile, side, price and position-covered quantity. */
export interface PriceLevel { timestamp: number; venue: string; symbol: string; profile: PriceLevelProfile; side: PriceLevelSide; price: number; quantity: number }
/** One profile's current levels ordered by ascending price; a newer snapshot replaces the whole profile. */
export interface PriceLevelsSnapshot { timestamp: number; venue: string; symbol: string; profile: PriceLevelProfile; levels: readonly PriceLevel[] }
/** Extended capability declaration for a Price Levels source (outside the base DataType union). */
export interface PriceLevelsCapability { readonly dataType: 'priceLevels'; readonly instruments: readonly string[]; readonly profiles: readonly PriceLevelProfile[] }
