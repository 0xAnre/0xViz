# Fixed Range Volume Profile (FRVP)

Drawing Tool contract implementation for a selected chart time range volume-by-price profile. No
dependencies; `referenceFixture.ts`, tests and `preview.html` are non-shipped local/test assets and
are never imported by `app/`.

## Conventions

- **Range selection:** two finite chart anchors with distinct UTC-millisecond times, normalized to
  `[fromTime, toTime]`. Candles are deduplicated by `openTime` (last wins), sorted, and included when
  `openTime` falls inclusively in the range. Anchor prices are kept for handle geometry; the profile
  price span comes from the selected candles' `low`/`high`.
- **Bucket definition:** `buckets` equal-width contiguous price buckets (default 24) spanning
  `[lowPrice, highPrice]`; a flat selected price range collapses to one zero-width bucket.
- **Volume allocation:** each selected candle's volume is allocated uniformly across its `low`-`high`
  span; a bucket receives `volume * overlap / (high - low)`. Zero-range candles assign all volume to
  the bucket containing their price (clamped to the last bucket). Zero-volume candles add nothing.
- **POC:** lowest-index bucket with maximum volume (lowest-price tie-break); POC price is the bucket
  midpoint.
- **Value area:** `valueAreaPercent` (default 70, domain `(0, 100]`) of total selected volume.
  Starting at POC, repeatedly add the greater of the next untaken bucket above or below the area
  (upper on ties; only the available side at range edges) until accumulated volume reaches the
  target. VAH/VAL are the upper/lower edges of the highest/lowest value-area buckets.
- **Units:** prices, bucket bounds and bucket size in quote currency; candle, bucket and value-area
  volume in base units.
- **Reference and tolerance:** expected values in `referenceFixture.ts` come from an exact-rational
  Fraction reference computation. Numeric comparison uses `|actual - expected| <= 1e-6 + 1e-9 * |expected|`.
- **Run:** `node tools/drawings/fixed-range-volume-profile/fixedRangeVolumeProfile.test.ts`.
