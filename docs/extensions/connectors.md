# Connectors

A Connector owns one source's transport, reconnects and normalization and implements the `Connector` contract in [contracts/connector.ts](../../contracts/connector.ts).

| Contract field | Requirement |
| --- | --- |
| `identity` | [`ModuleIdentity`](../../contracts/module.ts) matching the Connector's metadata record. |
| `availableData` | `DataCapability[]`; must match `ConnectorMetadata.capabilities`. |
| `subscribeTrades` | Subscribes to normalized `Trade` values ([contracts/trades.ts](../../contracts/trades.ts)); never called for an instrument outside `availableData`; the returned `unsubscribe()` must be idempotent. |
| `fetchCandleHistory` | Required when declaring `candles`; resolves to normalized [`Candle`](../../contracts/candles.ts) history sorted ascending by `openTime` with one candle per `openTime`; rejects when history cannot be loaded. |
| `subscribeCandles` | Required when declaring `candles`; delivers normalized live `Candle` updates; the returned `unsubscribe()` must be idempotent. |

Connectors never depend on Tools, Canvas or the engine. Keep source-specific code in its own module directory (for example [connectors/binance/connector.ts](../../connectors/binance/connector.ts)). Implement an existing data contract without adding source-specific branches to the engine, Canvas or Tools. Keep exchange access read-only and keep credentials and secrets out of metadata and presets.

## Metadata and registration

Use [`ConnectorMetadata`](../../contracts/module.ts): `type: 'connector'`, identity fields and `capabilities: DataCapability[]`. Add the plain record to `MODULE_METADATA` in [app/modules.ts](../../app/modules.ts); the ID must be unique. Keep `availableData` synchronized with metadata. The registry stores metadata only; implementations are supplied to engines at composition points (for example [`createTradesEngine`](../../engine/tradesEngine.ts) takes `Connector` instances).

## Compatibility

[`moduleRegistry.checkCompatibility(toolId, connectorId)`](../../app/registry.ts) checks declared Tool and Connector capabilities for a shared `dataType` and at least one common instrument. A Connector implementing Trades works with existing Trades Tools without changing them. [`validateCompatibility`](../../workspace/validation/validator.ts) checks IDs, versions and capability keys for widgets and presets.
