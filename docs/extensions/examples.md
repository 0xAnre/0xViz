# Examples and templates

Examples and templates in this directory are non-executable documentation/configuration. They contain no auto-install, remote fetch, dynamic import or generated-code execution.

## Template files

| File | Purpose |
| --- | --- |
| [templates/module-metadata.json](templates/module-metadata.json) | Example plain records for all four `ModuleType` values: Tool, Connector, Indicator and Drawing Tool. Replace `example-*` IDs, author, version and capabilities; each record matches [`ModuleMetadata`](../../contracts/module.ts). Add one record to `MODULE_METADATA` in [app/modules.ts](../../app/modules.ts) or pass the array to `createModuleRegistry` in a test. |
| [templates/widget-config.json](templates/widget-config.json) | Example [`WidgetConfig`](../../workspace/core/model.ts) for the installed `kpi-card` × `binance-usdm` Trades BTCUSDT selection with `requiredModules` constraints. |

## Tool and Connector contract skeletons

Documentation skeleton only; implement inside the module's own directory and import the contract types from [contracts/index.ts](../../contracts/index.ts). Placeholder symbols must be replaced by real components or transport code.

```ts
const exampleTool: Tool = {
  identity: { id: 'example-tool', displayName: 'Example Tool', version: '0.1.0', author: 'your-handle' },
  defaultSize: { w: 12, h: 18 },
  supportedData: [{ dataType: 'trades', instruments: ['BTCUSDT'] }],
  body: ExampleToolBody, // ComponentType<ToolViewProps>; display data from the engine
}
const exampleConnector: Connector = {
  identity: { id: 'example-connector', displayName: 'Example Connector', version: '0.1.0', author: 'your-handle' },
  availableData: [{ dataType: 'trades', instruments: ['BTCUSDT'] }],
  subscribeTrades: ExampleSubscribeTrades, // TradesSubscription; idempotent unsubscribe
}
```

Indicator and Drawing Tool implementation contracts are pending later slices; use their metadata records in `templates/module-metadata.json` for registration and compatibility checks. `templates/widget-config.json` shows the non-executable preset configuration shape.

## Reproducible checks

Run from the repository root:

- `git diff --check` — no whitespace errors or conflict markers.
- `node app/registry.test.ts` — static registry metadata, unique IDs and Tool/Connector compatibility behavior.
- `node workspace/validation/validator.test.ts` — canonical validator IDs, version constraints, capabilities and missing-module reports.
- `node --input-type=module -e "import metadata from './docs/extensions/templates/module-metadata.json' with { type: 'json' }; import { createModuleRegistry } from './app/registry.ts'; const registry = createModuleRegistry(metadata); if (registry.list().length !== metadata.length) throw new Error('metadata registry mismatch'); console.log('PASS: example metadata records:', registry.list().length)"` — parses the metadata template and builds a unique-ID metadata registry without loading implementations.
- `node --input-type=module -e "import widget from './docs/extensions/templates/widget-config.json' with { type: 'json' }; import { moduleRegistry } from './app/modules.ts'; import { validateCompatibility } from './workspace/validation/validator.ts'; const report = validateCompatibility({ modules: widget.requiredModules }, moduleRegistry); if (!report.compatible || moduleRegistry.checkCompatibility(widget.toolId, widget.connectorId).compatible !== true) throw new Error(JSON.stringify(report.issues)); console.log('PASS: widget template requirements:', report.results.length)"` — validates the widget template against installed registry metadata and checks its Tool × Connector pair.
- Resolve every relative Markdown link in `docs/extensions/` before publishing; all linked contract, registry and template files must exist. Verify scope with `git diff --name-only origin/main...HEAD` (only `docs/extensions/` for this docs slice).
