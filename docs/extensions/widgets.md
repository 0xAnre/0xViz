# Widgets

A Widget is a configuration, not a `ModuleType` in the registry: it is a **Tool × Connector × Data** selection. The existing shapes are [`DataSelection`](../../contracts/module.ts), [`ToolViewProps`](../../contracts/tool.ts), and [`WidgetConfig` / `ModuleRequirement`](../../workspace/core/model.ts).

## Widget configuration

| Field | Meaning |
| --- | --- |
| `toolId` | Registry metadata ID of the Tool that renders the widget. |
| `connectorId`, `dataType`, `instrument` | Completed Data selection supplied to the Tool; each series can have its own Connector. |
| `settings` | JSON settings object; never place secrets in exported presets. |
| `requiredModules` | `ModuleRequirement[]` (`id`, `version`) checked against registry metadata. Widget format version (`WORKSPACE_FORMAT_VERSION`) is separate from module versions. |

`containerId` links a widget to its Container in a Screen layout.

## Creating a compatible widget

1. Read metadata from the static registry, for example `moduleRegistry.list('tool')` and `moduleRegistry.list('connector')` in [app/registry.ts](../../app/registry.ts).
2. Choose a Tool and Connector whose declared capabilities match: `moduleRegistry.checkCompatibility(toolId, connectorId)` returns a compatible reason naming the shared `dataType` and instrument.
3. Build a `WidgetConfig` with the selected data, settings and `requiredModules` (IDs plus compatible versions and capabilities). Validate it with [`validateCompatibility`](../../workspace/validation/validator.ts) against registry metadata only; checking never fetches, installs or executes module code.
4. A missing or incompatible module preserves the Container, its placement and the widget's settings and shows a warning through existing [Container](../../container/Container.tsx) and [CompatibilityWarning](../../ui/compatibility/CompatibilityWarning.tsx) surfaces. Only dependent widgets warn.

Presets are non-executable configuration. They carry module IDs, compatible versions and settings, never executable code, and are validated on open and import. The repository never auto-installs or executes code from a preset. See [templates/widget-config.json](templates/widget-config.json) and [templates/module-metadata.json](templates/module-metadata.json).

## Manual and AI creation paths

The manual Widget Builder and the future optional AI chatbox must use the same registry metadata, compatibility rules and widget creation mechanism. See [AI integration boundary](ai-boundary.md).
