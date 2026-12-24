# 0xViz Architecture

This document records the approved target architecture for 0xViz contributors. It describes
boundaries and rules, not existing modules: implementation arrives slice by slice (see
[Create only when needed](#create-only-when-needed)). 0xViz is a browser-first crypto market
workspace; it processes data and renders widgets in the browser with no mandatory application
backend.

## Feature-based modular architecture and boundaries

Code is grouped by responsibility so a contributor can work inside one module and its contract.
The planned directories are:

| Directory | Responsibility |
| --- | --- |
| `app/` | Start the application and register module definitions. |
| `canvas/` | Place and manage Containers. |
| `container/` | Provide the shared frame and actions. |
| `tools/` | Implement visualization Tools. |
| `connectors/` | Isolate each source's connection and conversion logic. |
| `indicators/` | Implement independent formulas such as RSI, VWAP and CVD. |
| `engine/` | Coordinate streams, subscriptions and shared calculations. |
| `workspace/` | Manage Workspaces and saved configurations. |
| `ui/` | Supply shared interface components. |
| `contracts/` | Define Widget, Drawing Tool, Connector, Indicator and Data contracts. |

Conceptual areas map onto those directories. These are mappings, not additional directories: do not
create `core/`, `data/` or `widgets/`.

| Area | Maps to |
| --- | --- |
| App | `app/` |
| UI | `ui/` |
| Widgets | `canvas/` + `container/` + `tools/` |
| Connectors | `connectors/` |
| Data | `engine/` + Data contracts in `contracts/` |
| Indicators | `indicators/` |
| Core | `contracts/` + `engine/` + `workspace/` |

## Module ownership and dependency rules

Each responsibility has one owner:

- **Canvas** owns placement only: adding/removing Containers, initial Tool size, movement, resizing,
  stacking and layout for the Workspace. It holds no chart, data source or calculation logic.
- **Container** owns the shared frame, appearance and dimensions: the Header (title, drag area, Tool
  controls, common actions, close) and the Body.
- **Tools** (Widget content) display results and manage interaction, state, settings and
  Tool-specific Header controls. Tools never open direct exchange connections or repeat shared
  calculations.
- **Connectors** own source rules and normalization: available instruments and data types, supported
  transports, reconnects, and mapping source fields to shared data contracts.
- **Indicators** own formulas and expose them through the Indicator Contract.
- **Engine** owns subscriptions, calculation reuse and delivery of results to subscribers.
- **Contracts** define shared interfaces: Widget, Drawing Tool, Connector, Indicator and Data.
- **Workspace** owns saved layouts and settings.

Dependency direction:

- Tools depend on contracts and the engine; the engine never depends on Tools.
- Connectors do not depend on Tools or Canvas.
- Implementing an existing contract requires no source-specific change to the engine, Canvas or Tools;
  no source-specific condition is allowed in the engine, Canvas or Tools for a Connector that
  implements existing contracts.
- A compatible module should fit without changes to Canvas, the Container or unrelated Tools.

## Shared Data Engine and browser-first computation

Computation runs in the browser. WebSocket carries live feeds (trades, order book changes,
liquidations, candle updates); REST carries history and snapshots. One Connector can use both. A
provider outage affects only the data that depends on it; independent sources keep working.

Shared data flow:

1. The first consumer requests a series. The engine opens or reuses its subscription and starts any
   required indicator calculation.
2. Other consumers reuse the stream when source, instrument, data type and stream settings match;
   calculations also require matching inputs and parameters.
3. Each update produces one result per distinct calculation, delivered to the relevant subscribers.
4. When the last consumer leaves, stop that calculation; unsubscribe from an input stream only once no
   widget or calculation uses it, and preserve other subscriptions on the same connection.

Validation libraries stay out of the browser bundle.

## Simple static registry strategy

Tools, Connectors, Indicators and Drawing Tools register through one static registration mechanism
and follow their respective contracts. A record contains a unique ID, display name, type, version,
author and capabilities.

- A Connector declares the data it can supply.
- An Indicator declares its inputs and outputs.
- Menus and the manual Widget Builder read registry metadata without loading every implementation.
- The Compatibility Validator checks a widget's required module IDs and compatible versions against
  the registry records.
- A missing or incompatible module preserves the Container, placement and settings and shows a
  warning.
- Never auto-install or execute code from a preset.

## Third-party component integration

A community or third-party module implements the relevant contract (Tool/Widget, Connector,
Indicator, Drawing Tool) and registers through the registry. Implementing an existing contract
requires no source-specific change to the engine, Canvas or Tools. Source-specific files stay in
their own module directory, for example `connectors/bybit/`. Every new dependency needs a recorded
decision and a licence check, and the browser bundle stays lean.

## Predefined widget definitions and their ownership

A Widget is a **Tool × Connector × Data** selection: a Tool defines how to display data, a Connector
identifies the source, and Data identifies the instrument and what to display. Each series can have
its own Connector.

**Predefined Widgets** are official presets created or selected by the maintainer and shown in the
Widget Library's Predefined Widgets area. Users start on a blank Canvas until they choose a preset.
The shipped presets are:

- **BTC Price Card** — KPI Card × Binance × BTCUSDT Trades → Last Price.
- **BTC Liquidations Table** — Table × Binance × BTCUSDT Liquidations.
- **BTC Candlestick Chart** — Candlestick Chart × Binance × BTCUSDT Candles.
- **BTC VWAP Workspace** — a five-chart Workspace layout.

Ownership:

- Module implementations and contracts are owned by their Tool, Connector and Indicator directories.
- Predefined widget preset definitions are curated, non-executable configuration owned and approved
  by the maintainer in the library/Predefined Widgets area.
- A contributed preset may be included with a "Created by @username" credit.
- Personal saves and imports stay personal unless selected for the official list.
- Preset definitions are configuration only: they carry no executable code, reference required module
  IDs and compatible versions, and are validated on open and on import.
- No widget preset implementation is part of this documentation task.

## Create only when needed

The repository currently contains only `LICENSE`; the minimal `app/` foundation arrives with the
separate app-scaffold slice. The other directories, contracts and the registry are created by the
slice that introduces them. This document describes target boundaries and rules, not existing
modules; build the infrastructure a current slice requires and justify each new dependency,
abstraction and layer.
