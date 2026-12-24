# AI integration boundary

This document records a high-level boundary only. It introduces no AI implementation, provider integration, chatbox UI, account or key flow, backend service or dependency. Those decisions are explicitly deferred to a later user decision.

## Intended integration path

The optional AI chatbox is a future entry point into the same widget creation mechanism as the manual flow:

1. Translate a natural-language request into supported Builder choices: a Tool × Connector × Data selection with settings.
2. Read the same static registry metadata through the existing registry rather than maintaining a parallel catalog.
3. Apply the same compatibility rules ([`checkCompatibility`](../../app/registry.ts) and [`validateCompatibility`](../../workspace/validation/validator.ts)) before creating a [`WidgetConfig`](../../workspace/core/model.ts).
4. Create the widget through the same creation mechanism as the manual flow. The same choices and settings must produce the same widget through either path. The model does not need to write or execute code.

AI must not bypass compatibility, auto-install modules, execute generated code, fetch or dynamically load module code, or drop Container placement and settings when a module is missing or incompatible. Missing or incompatible modules follow the existing warning behavior.

## Explicitly deferred decisions

Provider selection and support, local-model versus account connection, model orchestration, credential/account and key handling, user consent and privacy for private inputs, conversation storage, chatbox interface and any backend/proxy are deferred to a later user decision and separate scoped task. No such code, routes, dependencies or presets exist in this slice. Keep secrets and credentials out of metadata, presets and exported configurations; follow the project security rules when a future task defines the provider flow.
