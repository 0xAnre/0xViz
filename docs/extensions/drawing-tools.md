# Drawing Tools

Drawing Tools standardize creation, selection, editing, visibility, locking, settings, deletion and persistence while implementing their own drawing and calculation behavior. The approved architecture places shared interactions and persistence in the Drawing Tool Contract, which belongs to a later approved slice. Today [contracts/module.ts](../../contracts/module.ts) defines only `DrawingToolMetadata`; no typed Drawing Tool implementation contract exists yet. Do not invent a parallel SDK abstraction or change unrelated core code for a compatible drawing tool.

## Metadata and registration

Add a plain [`DrawingToolMetadata`](../../contracts/module.ts) record to `MODULE_METADATA` in [app/modules.ts](../../app/modules.ts):
- `type: 'drawing-tool'`, unique `id`, `displayName`, `version`, `author`;
- `capabilities: string[]` declares capability keys; typed drawing capabilities belong to the later Drawing Tool Contract. Use consistent plain keys until then.

Registration is metadata-only: the static registry never loads drawing or calculation code. When the approved Drawing Tool Contract lands, implement it in its module directory with the same identity and reuse its shared operations instead of duplicating them.

## Compatibility

[`validateCompatibility`](../../workspace/validation/validator.ts) checks a drawing-tool requirement's ID, version constraint and declared `capabilities` keys against registry metadata using string capability keys. [`moduleRegistry.checkCompatibility`](../../app/registry.ts) is Tool × Connector only. No drawing-tool code is loaded during compatibility checks. See [Examples and templates](examples.md) for the metadata template.
