# Third-Party Notices

This file preserves notices for third-party code adapted into or used by 0xViz. It complements the project `LICENSE` and does not replace it.

## Bklit UI (adapted presentation patterns)

The Sparkline and KPI Card components under `ui/visualizations/` are a simplified, animation-free 0xViz-owned adaptation of the MIT-licensed Sparkline and stat-card/KPI patterns from [bklit/bklit-ui](https://github.com/bklit/bklit-ui) (`packages/ui`). `packages/studio` was not copied. No Bklit runtime dependencies (Motion, Chart Context, chart-data-override, NumberFlow, Base UI, Geo, Sankey) are used.

MIT License — Copyright (c) 2026 uixmat

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## D3 modules

Direct dependencies in `package.json` and their transitive dependencies are ISC licensed:

| Package | Version | Copyright | Licence |
| --- | --- | --- | --- |
| `d3-array` | 3.2.5 | Copyright 2010-2026 Mike Bostock | ISC |
| `d3-scale` | 4.0.3 | Copyright 2010-2026 Mike Bostock | ISC |
| `d3-shape` | 3.2.1 | Copyright 2010-2026 Mike Bostock | ISC |
| `d3-path` | 3.1.1 | Copyright 2015-2026 Mike Bostock | ISC |
| `d3-color` | 3.1.1 | Copyright 2010-2026 Mike Bostock | ISC |
| `d3-format` | 3.1.3 | Copyright 2010-2026 Mike Bostock | ISC |
| `d3-interpolate` | 3.0.2 | Copyright 2010-2026 Mike Bostock | ISC |
| `d3-time` | 3.1.1 | Copyright 2010-2026 Mike Bostock | ISC |
| `d3-time-format` | 4.1.1 | Copyright 2010-2026 Mike Bostock | ISC |
| `internmap` | 2.0.3 | Copyright 2021 Mike Bostock | ISC |

ISC License (applies to each package listed above):

Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

Development-only TypeScript declarations (not shipped in the browser bundle): `@types/d3-array` 3.2.2, `@types/d3-scale` 4.0.9, `@types/d3-shape` 3.2.0, `@types/d3-path` 3.1.1, `@types/d3-time` 3.0.4 — MIT License, Copyright (c) Microsoft Corporation.

## TradingView Lightweight Charts

`lightweight-charts` 5.4.0 is an Apache License 2.0 runtime dependency used by the Candlestick Chart Tool. Its required NOTICE attribution is preserved verbatim below:

TradingView Lightweight Charts™
Copyright (с) 2025 TradingView, Inc. https://www.tradingview.com/

The chart UI displays this attribution and links to [TradingView](https://www.tradingview.com/) (the chart `attributionLogo` link satisfies the same requirement). The library incorporates parts of tslib under the BSD Zero Clause License, Copyright (c) Microsoft Corporation. Its bundled dependency `fancy-canvas` 2.1.0 is MIT licensed, Copyright (c) 2019 TradingView, Inc:

MIT License — Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

Upstream license: https://github.com/tradingview/lightweight-charts/blob/v5.4.0/LICENSE
