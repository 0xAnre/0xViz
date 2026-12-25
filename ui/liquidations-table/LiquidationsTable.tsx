/** Pure presentational bounded Liquidations Table; pre-formatted rows, semantic theme tokens only. */
export interface LiquidationsTableRow { readonly key: string; readonly time: string; readonly side: string; readonly price: string; readonly quantity: string; readonly notional: string; readonly tone: string }
export interface LiquidationsTableProps { rows: readonly LiquidationsTableRow[]; label?: string; className?: string }
export function LiquidationsTable({ rows, label = 'Latest live Liquidations', className }: LiquidationsTableProps) {
  const tableClass = 'w-full table-fixed border-collapse text-[0.65rem] leading-tight tabular-nums text-card-foreground'
  return (
    <table aria-label={label} data-liquidations-table="" className={className ? `${tableClass} ${className}` : tableClass}>
      <thead className="sticky top-0 z-[1] bg-card"><tr className="border-b border-border text-muted-foreground">
        <th scope="col" className="px-1.5 py-1 text-left font-medium">Time</th><th scope="col" className="px-1.5 py-1 text-right font-medium">Side</th>
        <th scope="col" className="px-1.5 py-1 text-right font-medium">Price</th><th scope="col" className="px-1.5 py-1 text-right font-medium">Quantity</th>
        <th scope="col" className="px-1.5 py-1 text-right font-medium">Notional</th>
      </tr></thead>
      <tbody>{rows.map((row) => (
        <tr key={row.key} data-liquidations-row="" className="border-b border-border/50 last:border-b-0">
          <td data-liquidations-cell="time" className="px-1.5 py-0.5 text-left tabular-nums">{row.time}</td><td data-liquidations-cell="side" className="px-1.5 py-0.5 text-right font-medium" style={{ color: row.tone }}>{row.side}</td>
          <td data-liquidations-cell="price" className="px-1.5 py-0.5 text-right tabular-nums">{row.price}</td><td data-liquidations-cell="quantity" className="px-1.5 py-0.5 text-right tabular-nums">{row.quantity}</td>
          <td data-liquidations-cell="notional" className="px-1.5 py-0.5 text-right tabular-nums">{row.notional}</td>
        </tr>))}</tbody>
    </table>
  )
}
