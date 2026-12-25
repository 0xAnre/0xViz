# Indicators

Indicators own formulas and are independent of charts. The approved architecture places them in the planned `indicators/` directory; the Indicator implementation contract and typed input/output capabilities are scheduled for a later approved slice. Today [contracts/module.ts](../../contracts/module.ts) defines only `IndicatorMetadata`; no `contracts/indicator.ts` or indicator engine exists yet. Do not invent a parallel SDK abstraction or change unrelated core code for an indicator.

## Metadata and registration

Add a plain [`IndicatorMetadata`](../../contracts/module.ts) record to `MODULE_METADATA` in [app/modules.ts](../../app/modules.ts):
- `type: 'indicator'`, unique `id`, `displayName`, `version`, `author`;
- `capabilities: string[]` declares the indicator's capability keys. Exact typed input/output capability names belong to the later Indicator contract; until then use consistent plain keys and mirror them in any requirements that reference them.

Metadata is plain data; registration loads no implementation or formula code. When the approved Indicator contract lands, implement it in `indicators/` with the same identity and document inputs, settings, formula, initialization and output as required by that contract. An indicator producing an already supported series should fit without chart-specific conditions.

## Compatibility

[`validateCompatibility`](../../workspace/validation/validator.ts) checks an indicator requirement's ID, semver version constraint and declared `capabilities` keys against registry metadata (`declaredCapabilityKeys` accepts string capability keys). [`moduleRegistry.checkCompatibility`](../../app/registry.ts) is Tool × Connector only, not an Indicator check. No indicator code is loaded during compatibility checks. See [Examples and templates](examples.md) for the metadata template.
