# 0xViz Extension SDK

The Extension SDK is a documentation-first surface: existing contracts, the static metadata registry and the canonical Compatibility Validator. There is no separate SDK package, runtime loader or framework. A supported module implements its existing contract, adds a plain metadata record to the static table and is validated through existing code. Presets and examples never install or execute code.

## Guides

| Subject | Guide | Existing files |
| --- | --- | --- |
| Tool | [Tools](tools.md) | [contracts/tool.ts](../../contracts/tool.ts), [contracts/module.ts](../../contracts/module.ts) |
| Connector | [Connectors](connectors.md) | [contracts/connector.ts](../../contracts/connector.ts), [contracts/module.ts](../../contracts/module.ts) |
| Indicator | [Indicators](indicators.md) | [contracts/module.ts](../../contracts/module.ts) |
| Drawing Tool | [Drawing Tools](drawing-tools.md) | [contracts/module.ts](../../contracts/module.ts) |
| Widget | [Widgets](widgets.md) | [contracts/module.ts](../../contracts/module.ts), [contracts/tool.ts](../../contracts/tool.ts), [workspace/core/model.ts](../../workspace/core/model.ts) |
| Examples and templates | [Examples and templates](examples.md) | [templates/module-metadata.json](templates/module-metadata.json), [templates/widget-config.json](templates/widget-config.json) |
| AI boundary | [AI integration boundary](ai-boundary.md) | — |

## Adding a supported module

1. Implement the existing contract inside the module's own directory (planned ownership: `tools/`, `connectors/<source>/`, `indicators/` and drawing-tool directories per [architecture](../architecture/README.md)). Tools display data and never open exchange connections; Connectors own transport, reconnects and normalization and never depend on Tools, Canvas or the engine.
2. Keep identity aligned: implementation `identity` ([`ModuleIdentity`](../../contracts/module.ts)) matches the metadata record's `id`, `displayName`, `version` and `author`. IDs must be unique in the static registry; `type` is `'tool' | 'connector' | 'indicator' | 'drawing-tool'`.
3. Declare capabilities: Tools and Connectors use `DataCapability[]` (`dataType: 'trades' | 'candles'`, `instruments`); Indicators and Drawing Tools use `string[]` until their typed capability contracts arrive. Tool `supportedData` and Connector `availableData` must match their metadata `capabilities`.
4. Register plain metadata: add one record to `MODULE_METADATA` in [app/modules.ts](../../app/modules.ts). [`createModuleRegistry`](../../app/registry.ts) rejects duplicate IDs. Registry metadata is plain data; menus and compatibility checks never load implementations.
5. Check compatibility: [`moduleRegistry.checkCompatibility`](../../app/registry.ts) checks a Tool's supported data against a Connector's available data (shared `dataType` and at least one common instrument). [`validateCompatibility`](../../workspace/validation/validator.ts) checks widget and preset requirements (module IDs, semver constraints and capability keys) against registry metadata only.
6. No unrelated core edits: implementing an existing contract requires no source-specific change to `engine/`, Canvas, Container or unrelated Tools. A missing or incompatible module preserves Container, placement and settings and shows a warning.

## Current repository state

[app/modules.ts](../../app/modules.ts) registers metadata for `kpi-card` (Tool, `trades:BTCUSDT`) and `binance-usdm` (Connector, `trades:BTCUSDT`). Current implementation contracts are [contracts/tool.ts](../../contracts/tool.ts), [contracts/connector.ts](../../contracts/connector.ts), [contracts/candles.ts](../../contracts/candles.ts), [contracts/candleSeries.ts](../../contracts/candleSeries.ts) and [contracts/trades.ts](../../contracts/trades.ts). The Binance connector implementation lives in [connectors/binance/connector.ts](../../connectors/binance/connector.ts). Indicator and Drawing Tool implementation contracts are not present yet; their metadata types and generic compatibility validation exist in [contracts/module.ts](../../contracts/module.ts).

## Non-executable boundary

Examples, templates and presets are documentation/configuration only. They must not contain executable code, auto-install behavior, remote fetches, dynamic imports or generated-code execution. Keep secrets and machine-specific paths out of metadata and presets. Exchange access stays read-only.
