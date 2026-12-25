// Deterministic MarketLens Price Levels connector checks with a mocked transport and a public L4 fixture; no network or CCXT.
import type { PriceLevelProfile, PriceLevelsSnapshot } from '../../contracts/index.ts'
import { MARKETLENS_AVAILABLE_DATA, MARKETLENS_EXTENDED_AVAILABLE_DATA, MARKETLENS_IDENTITY, MARKETLENS_LIQUIDATIONS_URL, MARKETLENS_PRICE_LEVELS_DATA, MARKETLENS_TPSL_URL, createMarketLensConnector, type MarketLensTransport, type MarketLensTransportHandlers } from './connector.ts'
import { decodeMarketLens, type MarketLensFile, type MarketLensHead, type MarketLensRawRow } from './parquet.ts'
let checks = 0; function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
function equal(actual: unknown, expected: unknown, message: string): void { check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`) }
const same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message), messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error), tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))
const T0 = 1_700_000_000_000
const head = (over: Partial<MarketLensHead> = {}): MarketLensHead => ({ snapshot: false, channel: 'liquidations', coin: 'BTC', epoch: 'e1', seq: 1, ts: T0, ...over })
const row = (over: Partial<MarketLensRawRow> = {}): MarketLensRawRow => ({ id: null, ts: T0, price: null, size: null, user: null, positionSize: null, ...over })
const file = (over: Partial<MarketLensHead>, rows: MarketLensRawRow[]): MarketLensFile => ({ head: head(over), rows })
class FakeTransport implements MarketLensTransport {
  readonly requests: Array<{ url: string; handlers: MarketLensTransportHandlers; closed: number }> = []
  subscribe(url: string, handlers: MarketLensTransportHandlers) { const record = { url, handlers, closed: 0 }; this.requests.push(record); return { close: () => { record.closed += 1 } } }
  emitFile(index: number, value: MarketLensFile): void { this.requests[index].handlers.onFile(value) }
  emitError(index: number, error: unknown): void { this.requests[index].handlers.onError(error) }
}
const listener = (snapshots: PriceLevelsSnapshot[], errors: unknown[]) => ({ onPriceLevels(snapshot: PriceLevelsSnapshot) { snapshots.push(snapshot) }, onError(error: unknown) { errors.push(error) } })
{
  const c = createMarketLensConnector({ transport: new FakeTransport() })
  equal(`${c.identity.id}/${c.identity.displayName}/${c.identity.version}/${c.identity.author}`, 'marketlens/MarketLens Hyperliquid L4/0.1.0/0xViz', 'identity matches registry metadata')
  check(c.identity === MARKETLENS_IDENTITY && c.availableData === MARKETLENS_AVAILABLE_DATA && c.availableData.length === 0 && c.priceLevelsAvailableData === MARKETLENS_PRICE_LEVELS_DATA && c.extendedAvailableData === MARKETLENS_EXTENDED_AVAILABLE_DATA, 'stable identity and declared capabilities')
  same(c.priceLevelsAvailableData, [{ dataType: 'priceLevels', instruments: ['BTC'], profiles: ['liquidation', 'stop-loss', 'take-profit'] }], 'capability declares BTC and all three profiles')
  let rejected = 0; try { c.subscribeTrades('BTC', { onTrade() {} }) } catch { rejected += 1 }; try { c.subscribePriceLevels('ETH', 'liquidation', listener([], [])) } catch { rejected += 1 }; try { c.subscribePriceLevels('BTC', 'unknown' as PriceLevelProfile, listener([], [])) } catch { rejected += 1 }; equal(rejected, 3, 'unsupported trades instrument, instrument and profile are rejected synchronously')
}
{
  const t = new FakeTransport(), snaps: PriceLevelsSnapshot[] = [], errs: unknown[] = [], c = createMarketLensConnector({ transport: t, reconnectDelayMs: () => 0 }), at = T0 + 100
  const sub = c.subscribePriceLevels('BTC', 'liquidation', listener(snaps, errs))
  equal(`${t.requests.length}/${t.requests[0].url}`, `1/${MARKETLENS_LIQUIDATIONS_URL}`, 'first consumer opens the keyless liquidations endpoint')
  t.emitFile(0, file({ snapshot: true, seq: 5, ts: at }, [row({ user: 'long', price: 50_000, size: 0.5, ts: at - 100 }), row({ user: 'short', price: 60_000, size: -1, ts: at - 200 }), row({ user: 'bad', price: 0, size: 1 }), row({ user: 'remove', ts: null }), row({ user: 'zero', price: 45_000, size: 0 })]))
  same(snaps[0], { timestamp: at, venue: 'hyperliquid', symbol: 'BTC', profile: 'liquidation', levels: [{ timestamp: at - 100, venue: 'hyperliquid', symbol: 'BTC', profile: 'liquidation', side: 'long', price: 50_000, quantity: 0.5 }, { timestamp: at - 200, venue: 'hyperliquid', symbol: 'BTC', profile: 'liquidation', side: 'short', price: 60_000, quantity: 1 }] }, 'snapshot normalises sorted levels and drops invalid/removal rows')
  t.emitFile(0, file({ seq: 6, ts: at + 100 }, [row({ user: 'short', ts: null }), row({ user: 'long', price: 51_000, size: 1, ts: at + 50 }), row({ user: 'new', price: 55_000, size: -2, ts: at + 60 })]))
  same(snaps[1].levels.map((l) => [l.side, l.price, l.quantity]), [['long', 51_000, 1], ['short', 55_000, 2]], 'delta applies removal, replacement and upsert')
  t.emitFile(0, file({ seq: 6, ts: at + 100 }, [row({ user: 'long', price: 1, size: 1 })])); equal(snaps.length, 2, 'duplicate sequence delta ignored'); t.emitFile(0, file({ seq: 8, ts: at + 200 }, [])); check(errs.some((e) => messageOf(e).includes('sequence gap')) && t.requests[0].closed === 1, 'sequence gap reports error and closes socket')
  t.emitFile(0, file({ snapshot: true, seq: 9, ts: at + 150 }, [row({ user: 'stale', price: 1, size: 1 })])); equal(snaps.length, 2, 'stale reset emissions ignored')
  await tick(); equal(`${t.requests.length}/${t.requests[1].url}`, `2/${MARKETLENS_LIQUIDATIONS_URL}`, 'reset reconnects to the same endpoint')
  t.emitFile(1, file({ snapshot: true, epoch: 'e2', seq: 0, ts: at + 300 }, [row({ user: 'fresh', price: 70_000, size: 1 })])); equal(`${snaps.length}/${snaps[2].levels[0].price}`, '3/70000', 'reconnected stream resumes with a fresh snapshot')
  sub.unsubscribe(); sub.unsubscribe(); equal(t.requests[1].closed, 1, 'idempotent unsubscribe closes the active socket once')
  t.emitFile(1, file({ seq: 1, ts: at + 400 }, [row({ user: 'fresh', ts: null })])); equal(snaps.length, 3, 'late emissions after unsubscribe are ignored')
}
{
  const t = new FakeTransport(), snaps: PriceLevelsSnapshot[] = [], c = createMarketLensConnector({ transport: t, reconnectDelayMs: () => 0 }), at = T0 + 200
  const sub = c.subscribePriceLevels('BTC', 'stop-loss', listener(snaps, [])); equal(t.requests[0].url, MARKETLENS_TPSL_URL, 'stop-loss uses the shared tpsl endpoint')
  t.emitFile(0, file({ snapshot: true, channel: 'stop_losses', epoch: 's1', seq: 10, ts: at }, [row({ id: '1', price: 100_000, size: 0, positionSize: -2, ts: at - 10 }), row({ id: '2', price: 90_000, size: 0.5, positionSize: 2, ts: at - 20 }), row({ id: '3', price: 110_000, size: -1, positionSize: 0 }), row({ id: '4', price: null, size: null, positionSize: null, ts: null }), row({ id: '5', price: 0, size: 1, positionSize: 1 })]))
  same(snaps[0].levels.map((l) => [l.side, l.price, l.quantity]), [['short', 90_000, 0.5], ['long', 100_000, 2]], 'tpsl snapshot derives side and position-covered size and omits uncovered orders')
  t.emitFile(0, file({ snapshot: true, channel: 'take_profits', epoch: 't1', seq: 1, ts: at + 1 }, [row({ id: 'x', price: 1, size: 1, positionSize: 1 })])); equal(snaps.length, 1, 'sibling channel is ignored')
  t.emitFile(0, file({ channel: 'stop_losses', seq: 11, epoch: 's1', ts: at + 100 }, [row({ id: '1', ts: null }), row({ id: '2', price: 90_000, size: 0, positionSize: -1, ts: at + 50 }), row({ id: '6', price: 95_000, size: 0.25, positionSize: 1.5, ts: at + 60 })]))
  same(snaps[1].levels.map((l) => [l.side, l.price, l.quantity]), [['long', 90_000, 1], ['short', 95_000, 0.25]], 'tpsl delta removes by key, updates a whole-position order and adds a fixed order')
  sub.unsubscribe()
}
{
  const t = new FakeTransport(), snaps: PriceLevelsSnapshot[] = [], c = createMarketLensConnector({ transport: t, reconnectDelayMs: () => 0 }), sub = c.subscribePriceLevels('BTC', 'take-profit', listener(snaps, []))
  t.emitFile(0, file({ snapshot: true, channel: 'take_profits', seq: 11, epoch: 't1', ts: T0 }, [row({ id: 'tp', price: 120_000, size: 0, positionSize: -1 })])); t.emitFile(0, file({ snapshot: true, channel: 'stop_losses', seq: 12, epoch: 's1', ts: T0 }, [row({ id: 'sl', price: 80_000, size: 0, positionSize: -1 })]))
  equal(`${t.requests[0].url}/${snaps.length}/${snaps[0].profile}/${snaps[0].levels[0].side}`, `${MARKETLENS_TPSL_URL}/1/take-profit/long`, 'take-profit uses the tpsl channel profile'); sub.unsubscribe()
  const t2 = new FakeTransport(), errors: unknown[] = [], listenerError = new Error('listener failed'); let throwing = true, sub2 = createMarketLensConnector({ transport: t2, reconnectDelayMs: () => 0 }).subscribePriceLevels('BTC', 'liquidation', { onPriceLevels() { if (throwing) { throwing = false; throw listenerError } }, onError(error) { errors.push(error); throw new Error('error handler failed') } })
  t2.emitFile(0, file({ snapshot: true, seq: 1, ts: T0 }, [row({ user: 'u', price: 1, size: 1 })])); const upstream = new Error('transport failed'); t2.emitError(0, upstream); same(errors, [listenerError, upstream], 'throwing listener and transport errors are isolated and reported'); sub2.unsubscribe()
}
const FIXTURE = 'UEFSMRUAFRYVGiwVAhUKFQYVBgAACygCAAAAAgCAAgQAABUAFSAVJCwVAhUKFQYVBgAAEDwCAAAAAgGAAgQBsJDKu9VoFQAVHBUgLBUCFQoVBhUGAAAONAIAAAACAYACBAGwrbAFFQAVGhUeLBUCFQoVBhUGAAANMAIAAAACAYACBAGxqQIVABU0FTgsFQIVABUGFQYAABpkAgAAAAIB+2MznWgszX4KEglGQsIAwDUZUgsVABUWFRosFQIVChUGFQYAAAsoAgAAAAIAgAIEAAAVAhl8SAVvcmRlchUMABUEJQIYAmlkJRxMrBNAEgAAABUEJQIYAnRzJRJMjBEcHAAAAAAAFQQlAhgFcHJpY2UlChUCFSQsXBUCFSQAAAAVBCUCGARzaXplJQoVChUkLFwVChUkAAAAFQ4VKBUCGAR1c2VyABUEJQIYDXBvc2l0aW9uX3NpemUlChUKFSQsXBUKFSQAAAAWAhkcGWwmABwVBBklBgoZGAJpZBUCFgIWOBY8JghJHBUAFQoVAgAAACYAHBUEGSUGChkYAnRzFQIWAhZCFkYmREkcFQAVChUCAAAAJgAcFQQZJQYKGRgFcHJpY2UVAhYCFj4WQiaKAUkcFQAVChUCAAAAJgAcFQQZJQYKGRgEc2l6ZRUCFgIWPBZAJswBSRwVABUKFQIAAAAmABwVDhklAAYZGAR1c2VyFQIWAhZWFlomjAJJHBUAFQAVAgAAACYAHBUEGSUGChkYDXBvc2l0aW9uX3NpemUVAhYCFjgWPCbmAkkcFQAVChUCAAAAFoIDFgImCBaaAxQAABlsGAhzbmFwc2hvdBgFZmFsc2UAGAdjaGFubmVsGAxsaXF1aWRhdGlvbnMAGARjb2luGANCVEMAGAVlcG9jaBgNMTc5ODE1MjU0Njc5NgAYA3NlcRgFNTc2MzYAGAJ0cxgNMTc5ODE3NzM3NTI1NgAYCGhsLWZlZWRzGWwcAAAcAAAcAAAcAAAcAAAcAAAAIAIAAFBBUjE='
{
  const decoded = decodeMarketLens(Uint8Array.from(atob(FIXTURE), (char) => char.charCodeAt(0)).buffer as ArrayBuffer)
  same(decoded.head, { snapshot: false, channel: 'liquidations', coin: 'BTC', epoch: '1798152546796', seq: 57636, ts: 1798177375256 }, 'built-in decoder reads the MarketLens head metadata'); same(decoded.rows, [{ id: null, ts: 1798177375256, price: 563_900, size: -0.19033, user: '0xfb63339d682ccd7e0a12094642c200c03519520b', positionSize: null }], 'built-in decoder normalises decimal prices/sizes and account bytes')
  let rejected = ''; try { decodeMarketLens(new Uint8Array([1, 2, 3, 4]).buffer) } catch (error) { rejected = messageOf(error) }; check(rejected.includes('not a Parquet file'), 'decoder rejects a non-Parquet message')
}
console.log(`PASS: MarketLens connector checks (${checks} assertions)`)
