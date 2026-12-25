import type { Connector, DataCapability, DataType, ModuleIdentity, PriceLevel, PriceLevelProfile, PriceLevelsCapability, PriceLevelsListener, PriceLevelsSnapshot, PriceLevelsSubscription, TradesListener, TradesSubscription } from '../../contracts/index.ts'
import { decodeMarketLens, type MarketLensFile, type MarketLensRawRow } from './parquet.ts'
/** Independent native MarketLens connector for Hyperliquid L4 Price Levels: BTC only, read-only, keyless, CCXT-free; profiles liquidation, stop-loss and take-profit. */
export const MARKETLENS_IDENTITY: ModuleIdentity = { id: 'marketlens', displayName: 'MarketLens Hyperliquid L4', version: '0.1.0', author: '0xViz' }
export const MARKETLENS_VENUE = 'hyperliquid', MARKETLENS_INSTRUMENT = 'BTC'
export const MARKETLENS_PRICE_LEVEL_PROFILES: readonly PriceLevelProfile[] = ['liquidation', 'stop-loss', 'take-profit']
export const MARKETLENS_AVAILABLE_DATA: readonly DataCapability[] = [], MARKETLENS_PRICE_LEVELS_DATA: readonly PriceLevelsCapability[] = [{ dataType: 'priceLevels', instruments: [MARKETLENS_INSTRUMENT], profiles: MARKETLENS_PRICE_LEVEL_PROFILES }]
export type MarketLensExtendedDataType = DataType | 'priceLevels'
export interface MarketLensExtendedDataCapability { readonly dataType: MarketLensExtendedDataType; readonly instruments: readonly string[]; readonly profiles?: readonly PriceLevelProfile[] }
export const MARKETLENS_EXTENDED_AVAILABLE_DATA: readonly MarketLensExtendedDataCapability[] = [{ dataType: 'priceLevels', instruments: [MARKETLENS_INSTRUMENT], profiles: MARKETLENS_PRICE_LEVEL_PROFILES }]
export const MARKETLENS_LIQUIDATIONS_URL = 'wss://api.marketlens.app/data/hyperliquid/l4/liquidations/BTC', MARKETLENS_TPSL_URL = 'wss://api.marketlens.app/data/hyperliquid/l4/tpsl/BTC'
const PROFILE_CONFIG: Readonly<Record<PriceLevelProfile, { url: string; channel: string }>> = { liquidation: { url: MARKETLENS_LIQUIDATIONS_URL, channel: 'liquidations' }, 'stop-loss': { url: MARKETLENS_TPSL_URL, channel: 'stop_losses' }, 'take-profit': { url: MARKETLENS_TPSL_URL, channel: 'take_profits' } }
export interface MarketLensTransportHandlers { onFile(file: MarketLensFile): void; onError(error: unknown): void; onClose(): void }
export interface MarketLensTransport { subscribe(url: string, handlers: MarketLensTransportHandlers): { close(): void } }
export interface MarketLensConnectorOptions { transport?: MarketLensTransport; reconnectDelayMs?: (attempt: number) => number }
export interface MarketLensConnector extends Connector { readonly extendedAvailableData: readonly MarketLensExtendedDataCapability[]; readonly priceLevelsAvailableData: readonly PriceLevelsCapability[]; subscribePriceLevels(instrument: string, profile: PriceLevelProfile, listener: PriceLevelsListener): PriceLevelsSubscription }
const defaultReconnectDelayMs = (attempt: number): number => Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5))
function createWebSocketTransport(): MarketLensTransport { return { subscribe(url, handlers) {
    const socket = new WebSocket(url); socket.binaryType = 'arraybuffer'
    socket.onmessage = (event) => {
      const data = event.data
      if (typeof data === 'string') { try { const message = JSON.parse(data) as { ping?: unknown }; if (typeof message.ping === 'number' || typeof message.ping === 'string') socket.send(JSON.stringify({ pong: message.ping })) } catch { /* non-ping text frames are ignored */ } return }
      if (data instanceof ArrayBuffer) { try { handlers.onFile(decodeMarketLens(data)) } catch (error) { handlers.onError(error) } }
    }
    socket.onerror = () => handlers.onError(new Error('MarketLens socket error')); socket.onclose = () => handlers.onClose()
    return { close: () => { try { socket.close() } catch { /* close failures are ignored */ } } }
  } } }
function applyRow(book: Map<string, PriceLevel>, profile: PriceLevelProfile, row: MarketLensRawRow, headTs: number): void {
  const key = profile === 'liquidation' ? row.user : row.id; if (key === null) return
  if (profile === 'liquidation') {
    if ((row.price === null && row.size === null) || row.size === 0) { book.delete(key); return }
    if (row.price === null || row.size === null || !Number.isFinite(row.price) || row.price <= 0 || !Number.isFinite(row.size)) return
    book.set(key, { timestamp: row.ts ?? headTs, venue: MARKETLENS_VENUE, symbol: MARKETLENS_INSTRUMENT, profile, side: row.size > 0 ? 'long' : 'short', price: row.price, quantity: Math.abs(row.size) }); return
  }
  if (row.price === null && row.size === null && row.positionSize === null) { book.delete(key); return }
  if (row.price === null || row.size === null || !Number.isFinite(row.price) || row.price <= 0 || !Number.isFinite(row.size)) return
  const position = row.positionSize !== null && Number.isFinite(row.positionSize) ? row.positionSize : 0, covered = Math.abs(position), effective = row.size === 0 ? covered : Math.min(Math.abs(row.size), covered)
  if (covered <= 0 || !Number.isFinite(effective) || effective <= 0) { book.delete(key); return }
  book.set(key, { timestamp: row.ts ?? headTs, venue: MARKETLENS_VENUE, symbol: MARKETLENS_INSTRUMENT, profile, side: position < 0 ? 'long' : 'short', price: row.price, quantity: effective })
}
export function createMarketLensConnector(options: MarketLensConnectorOptions = {}): MarketLensConnector {
  const transport = options.transport ?? createWebSocketTransport(), reconnectDelayMs = options.reconnectDelayMs ?? defaultReconnectDelayMs
  return { identity: MARKETLENS_IDENTITY, availableData: MARKETLENS_AVAILABLE_DATA, priceLevelsAvailableData: MARKETLENS_PRICE_LEVELS_DATA, extendedAvailableData: MARKETLENS_EXTENDED_AVAILABLE_DATA,
    subscribeTrades(instrument: string, _listener: TradesListener): TradesSubscription { throw new Error(`Unsupported instrument "${instrument}" for ${MARKETLENS_IDENTITY.id}: trades are not supplied.`) },
    subscribePriceLevels(instrument: string, profile: PriceLevelProfile, listener: PriceLevelsListener): PriceLevelsSubscription {
      const config = PROFILE_CONFIG[profile]
      if (instrument !== MARKETLENS_INSTRUMENT || !config) throw new Error(`Unsupported MarketLens instrument/profile "${instrument}/${profile}" for ${MARKETLENS_IDENTITY.id}.`)
      let active = true, book: Map<string, PriceLevel> | null = null, epoch: string | undefined, seq: number | undefined, attempt = 0, timer: ReturnType<typeof setTimeout> | undefined, channel: { close(): void } | undefined, generation = 0
      const notifyError = (error: unknown): void => { try { listener.onError?.(error) } catch { /* listener errors stay isolated */ } }
      const closeChannel = (): void => { generation += 1; const current = channel; channel = undefined; try { current?.close() } catch { /* teardown is best effort */ } }
      const schedule = (immediate = false): void => {
        if (!active || (!immediate && timer !== undefined)) return
        closeChannel(); if (timer !== undefined) { clearTimeout(timer); timer = undefined }
        const delay = immediate ? 0 : reconnectDelayMs(attempt); attempt += 1
        timer = setTimeout(() => { timer = undefined; if (active) open() }, delay)
      }
      const reset = (message: string): void => { book = null; epoch = undefined; seq = undefined; notifyError(new Error(message)); schedule(true) }
      const emit = (headTs: number): void => {
        if (!book) return
        const snapshot: PriceLevelsSnapshot = { timestamp: headTs, venue: MARKETLENS_VENUE, symbol: MARKETLENS_INSTRUMENT, profile, levels: [...book.values()].sort((a, b) => a.price - b.price) }
        try { listener.onPriceLevels(snapshot) } catch (error) { notifyError(error) }
      }
      const handle = (file: MarketLensFile): void => {
        const head = file.head
        if (head.channel !== config.channel) return // the tpsl socket multiplexes its sibling channel
        if (head.coin !== MARKETLENS_INSTRUMENT) { reset(`Unexpected MarketLens coin "${head.coin}" for ${MARKETLENS_IDENTITY.id}.`); return }
        if (head.snapshot) { book = new Map(); epoch = head.epoch; seq = head.seq; attempt = 0; for (const row of file.rows) applyRow(book, profile, row, head.ts); emit(head.ts); return }
        if (!book || epoch === undefined || seq === undefined) { reset(`MarketLens ${profile} delta arrived before a snapshot.`); return }
        if (head.epoch !== epoch) { reset(`MarketLens ${profile} epoch changed; waiting for a fresh snapshot.`); return }
        if (head.seq === seq) return // duplicate delta
        if (head.seq !== seq + 1) { reset(`MarketLens ${profile} sequence gap (${seq + 1} expected, ${head.seq} received).`); return }
        seq = head.seq; attempt = 0; for (const row of file.rows) applyRow(book, profile, row, head.ts); emit(head.ts)
      }
      const open = (): void => {
        if (!active) return
        closeChannel(); const myGeneration = generation
        try {
          channel = transport.subscribe(config.url, {
            onFile: (file) => { if (active && generation === myGeneration) handle(file) },
            onError: (error) => { if (active && generation === myGeneration) { notifyError(error); schedule() } },
            onClose: () => { if (active && generation === myGeneration) schedule() },
          })
        } catch (error) { notifyError(error); schedule() }
      }
      open()
      return { unsubscribe(): void { if (!active) return; active = false; if (timer !== undefined) { clearTimeout(timer); timer = undefined }; closeChannel(); book = null; epoch = undefined; seq = undefined } }
    },
  }
}
