/** Minimal dependency-free Parquet reader for MarketLens Hyperliquid L4 files (Snappy pages, one row group, data page v1); BTC perp decimals: price 1, size 5. */
export interface MarketLensHead { snapshot: boolean; channel: string; coin: string; epoch: string; seq: number; ts: number }
export interface MarketLensRawRow { id: string | null; ts: number | null; price: number | null; size: number | null; user: string | null; positionSize: number | null }
export interface MarketLensFile { head: MarketLensHead; rows: MarketLensRawRow[] }
const text = new TextDecoder(); type State = { o: number }; type Obj = Record<number, any>; const u32 = (v: DataView, o: number): number => v.getUint32(o, true)
const zig = (n: number): number => (n >>> 1) ^ -(n & 1); const zigBig = (n: bigint): bigint => (n >> 1n) ^ -(n & 1n)
function rvi(v: DataView, s: State): number { let r = 0, sh = 0; for (;;) { const b = v.getUint8(s.o++); r |= (b & 127) << sh; if (!(b & 128)) return r; sh += 7 } }
function rvb(v: DataView, s: State): bigint { let r = 0n, sh = 0n; for (;;) { const b = v.getUint8(s.o++); r |= BigInt(b & 127) << sh; if (!(b & 128)) return r; sh += 7n } }
function readElement(v: DataView, s: State, t: number): any {
  if (t === 1 || t === 2) return t === 1; if (t === 3) return v.getInt8(s.o++); if (t === 4 || t === 5) return zig(rvi(v, s)); if (t === 6) return zigBig(rvb(v, s))
  if (t === 8) { const n = rvi(v, s), b = new Uint8Array(v.buffer, v.byteOffset + s.o, n); s.o += n; return b }
  if (t === 9) { const f = v.getUint8(s.o++), et = f & 15; let n = f >> 4; if (n === 15) n = rvi(v, s); return Array.from({ length: n }, () => readElement(v, s, et)) }
  if (t === 12) return readThrift(v, s); throw new Error(`MarketLens Parquet: unsupported thrift type ${t}`)
}
function readThrift(v: DataView, s: State): Obj { const out: Obj = {}; let fid = 0
  for (;;) { const f = v.getUint8(s.o++), t = f & 15; if (!t) return out; const d = f >> 4; fid = d ? fid + d : zig(rvi(v, s)); out[fid] = readElement(v, s, t) }
}
function snappy(input: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size); let p = 0, o = 0
  while (input[p++] & 128) { /* skip preamble varint */ }
  while (p < input.length) { const c = input[p++], kind = c & 3
    if (!kind) {
      let len = (c >>> 2) + 1; if (len > 60) { const width = len - 60; len = 0; for (let i = 0; i < width; i++) len |= input[p++] << (8 * i); len += 1 }
      out.set(input.subarray(p, p + len), o); p += len; o += len; continue
    }
    let len = c >>> 2, off = 0
    if (kind === 1) { len = ((c >>> 2) & 7) + 4; off = input[p++] | ((c >>> 5) << 8) } else if (kind === 2) { len += 1; off = input[p] | (input[p + 1] << 8); p += 2 } else { len += 1; off = u32(new DataView(input.buffer, input.byteOffset + p, 4), 0); p += 4 }
    if (!off || off > o) throw new Error('MarketLens Parquet: invalid Snappy offset'); for (let i = 0; i < len; i++) out[o + i] = out[o - off + i]; o += len
  }
  if (o !== size) throw new Error(`MarketLens Parquet: Snappy length ${o} != ${size}`); return out
}
function hybrid(data: Uint8Array, width: number, count: number): number[] {
  const out: number[] = []; let o = 0
  const vint = (): number => { let r = 0, sh = 0; for (;;) { const b = data[o++]; r |= (b & 127) << sh; if (!(b & 128)) return r; sh += 7 } }
  while (out.length < count) { const header = vint(), run = header >>> 1
    if (header & 1) {
      const start = o, values = run * 8; o += run * width; let bit = 0
      for (let j = 0; j < values && out.length < count; j++) { let acc = 0, pos = bit; for (let k = 0; k < width; k++) { acc |= ((data[start + (pos >> 3)] >> (pos & 7)) & 1) << k; pos++ } out.push(acc); bit += width }
    } else { let value = 0; for (let i = 0; i < ((width + 7) >> 3); i++) value |= data[o++] << (8 * i); for (let i = Math.min(run, count - out.length); i > 0; i--) out.push(value) }
  }
  return out
}
function delta(data: Uint8Array, count: number): bigint[] {
  if (!count) return []
  const s: State = { o: 0 }, view = new DataView(data.buffer, data.byteOffset, data.byteLength), out: bigint[] = new Array(count)
  const block = Number(rvb(view, s)), minis = Number(rvb(view, s)); rvb(view, s); let value = zigBig(rvb(view, s)); out[0] = value; let index = 1; const per = block / minis
  while (index < count) { const minDelta = zigBig(rvb(view, s)), widths = data.subarray(s.o, s.o + minis); s.o += minis
    for (let m = 0; m < minis && index < count; m++) { const width = widths[m]
      if (!width) { for (let j = 0; j < per && index < count; j++) { value += minDelta; out[index++] = value } continue }
      const bytes = Math.ceil(per * width / 8), buf = data.subarray(s.o, s.o + bytes); s.o += bytes; let bit = 0
      for (let j = 0; j < per && index < count; j++) { let acc = 0n, bits = 0, bytePos = bit >> 3, bitOff = bit & 7
        while (bits < width) { const take = Math.min(8 - bitOff, width - bits); acc |= BigInt((buf[bytePos] >> bitOff) & ((1 << take) - 1)) << BigInt(bits); bits += take; bytePos++; bitOff = 0 }
        bit += width; value += minDelta + acc; out[index++] = value
      }
    }
  }
  return out
}
function plain(data: Uint8Array, fixed: number, count: number): unknown[] { const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  return fixed ? Array.from({ length: count }, (_, i) => data.subarray(i * fixed, (i + 1) * fixed)) : Array.from({ length: count }, (_, i) => view.getBigInt64(i * 8, true))
}
const SCALES: Readonly<Record<string, number>> = { price: 1, size: 5, position_size: 5 }
/** Decodes one MarketLens L4 Parquet binary message into its head and normalised raw rows. */
export function decodeMarketLens(buffer: ArrayBuffer): MarketLensFile {
  const view = new DataView(buffer); if (buffer.byteLength < 8 || u32(view, buffer.byteLength - 4) !== 0x31524150) throw new Error('MarketLens L4 message is not a Parquet file')
  const metaLength = u32(view, buffer.byteLength - 8); if (metaLength > buffer.byteLength - 8) throw new Error('MarketLens Parquet metadata length exceeds the message')
  const root = readThrift(view, { o: buffer.byteLength - 8 - metaLength }), kv = new Map<string, string>()
  for (const entry of (root[5] ?? []) as Obj[]) kv.set(text.decode(entry[1] as Uint8Array), entry[2] ? text.decode(entry[2] as Uint8Array) : '')
  const snapshot = kv.get('snapshot'); if (snapshot !== 'true' && snapshot !== 'false') throw new Error('MarketLens L4 message has no head metadata')
  const head: MarketLensHead = { snapshot: snapshot === 'true', channel: kv.get('channel') ?? '', coin: kv.get('coin') ?? '', epoch: kv.get('epoch') ?? '', seq: Number(kv.get('seq')), ts: Number(kv.get('ts')) }
  const columns = new Map<string, unknown[]>(); let totalRows = 0
  for (const rowGroup of root[4] as Obj[]) { totalRows += Number(rowGroup[3])
    for (const chunk of rowGroup[1] as Obj[]) { const meta = chunk[3] as Obj, name = text.decode((meta[3] as Uint8Array[])[0]), compressed = Number(meta[7])
      let offset = meta[11] !== undefined ? Number(meta[11]) : Number(meta[9]); const end = offset + compressed, values: unknown[] = []; let dictionary: unknown[] | null = null
      while (offset < end) { const ps: State = { o: offset }, ph = readThrift(view, ps), body = ps.o, compressedSize = Number(ph[3]); offset = body + compressedSize
        const raw = new Uint8Array(view.buffer, view.byteOffset + body, compressedSize), page = ph[4] === 1 ? raw : snappy(raw, Number(ph[2]))
        if (ph[1] === 2) { dictionary = plain(page, name === 'user' ? 20 : 0, Number(ph[7][1])); continue }
        if (ph[1] !== 0) throw new Error(`MarketLens Parquet: unsupported page type ${ph[1]}`)
        const daph = ph[5] as Obj, numVals = Number(daph[1]), encoding = Number(daph[2]), len = u32(new DataView(page.buffer, page.byteOffset, page.byteLength), 0)
        const defs = hybrid(page.subarray(4, 4 + len), 1, numVals), defined = defs.reduce((a, b) => a + b, 0); let p = 4 + len, decoded: unknown[]
        if (encoding === 0) decoded = plain(page.subarray(p), name === 'user' ? 20 : 0, defined)
        else if (encoding === 8 || encoding === 2) { const width = page[p++]; if (!dictionary) throw new Error('MarketLens Parquet: dictionary page is missing'); const indices = width ? hybrid(page.subarray(p), width, defined) : new Array<number>(defined).fill(0); decoded = indices.map((i) => dictionary![i]) }
        else if (encoding === 5) decoded = delta(page.subarray(p), defined)
        else throw new Error(`MarketLens Parquet: unsupported encoding ${encoding}`)
        let vi = 0; for (let i = 0; i < numVals; i++) values.push(defs[i] ? decoded[vi++] : null)
      }
      const existing = columns.get(name) ?? []; existing.push(...values); columns.set(name, existing)
    }
  }
  const get = (name: string): unknown[] => columns.get(name) ?? [], hex = (value: unknown): string | null => value instanceof Uint8Array ? `0x${Array.from(value, (b) => b.toString(16).padStart(2, '0')).join('')}` : null
  const num = (name: string, value: unknown): number | null => value === null || value === undefined ? null : Number(value) / 10 ** SCALES[name]
  const id = get('id'), ts = get('ts'), price = get('price'), size = get('size'), user = get('user'), positionSize = get('position_size'), rows: MarketLensRawRow[] = new Array(totalRows)
  for (let i = 0; i < totalRows; i++) rows[i] = { id: id[i] === null || id[i] === undefined ? null : BigInt.asUintN(64, BigInt(id[i] as bigint)).toString(), ts: ts[i] === null || ts[i] === undefined ? null : Number(ts[i]), price: num('price', price[i]), size: num('size', size[i]), user: hex(user[i]), positionSize: num('position_size', positionSize[i]) }
  return { head, rows }
}
