# Tools

A Tool renders widget content in a Container and implements the `Tool` contract in [contracts/tool.ts](../../contracts/tool.ts).

| Contract field | Requirement |
| --- | --- |
| `identity` | [`ModuleIdentity`](../../contracts/module.ts) matching the Tool's metadata record. |
| `defaultSize` | `ToolSize` (`w`, `h` in grid units); Container and Canvas place it. |
| `supportedData` | `DataCapability[]`; must match `ToolMetadata.capabilities`. |
| `body` | `ComponentType<ToolViewProps>` rendered in the Container Body; receives `instanceId` and optional completed `selection`. |
| `settings`, `header` | Optional `ComponentType<ToolViewProps>` for Tool-specific settings and Header controls. |

Tools display results and manage interaction, state and settings. They never open direct exchange connections or repeat shared calculations; they consume contracts and the engine, and the engine never depends on Tools. A compatible Tool needs no change to [Canvas](../../canvas/Canvas.tsx), [Container](../../container/Container.tsx), the engine or unrelated Tools.

## Metadata and registration

Use [`ToolMetadata`](../../contracts/module.ts): `type: 'tool'`, `id`, `displayName`, `version`, `author` and `capabilities: DataCapability[]`. Add the plain record to `MODULE_METADATA` in [app/modules.ts](../../app/modules.ts); the ID must be unique. Keep implementation `identity` and `supportedData` synchronized with the metadata record. See [Examples and templates](examples.md).

## Compatibility

[`moduleRegistry.checkCompatibility(toolId, connectorId)`](../../app/registry.ts) accepts a Tool and Connector only when both declare capabilities, share a `dataType` and share at least one instrument; it returns `compatible` and a reason. [`validateCompatibility`](../../workspace/validation/validator.ts) validates a widget's required Tool ID, version constraint and capability keys against registry metadata.
