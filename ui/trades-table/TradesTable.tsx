/** Pure presentational bounded Trades Table; pre-formatted rows, semantic theme tokens only. */
export interface TradesTableRow { readonly key: string; readonly time: string; readonly price: string; readonly quantity: string; readonly side: string; readonly tone: string }
export interface TradesTableProps { rows: readonly TradesTableRow[]; label?: string; className?: string }
export function TradesTable({ rows, label = 'Latest live Trades', className }: TradesTableProps) {
  const tableClass = 'w-full table-fixed border-collapse text-[0.65rem] leading-tight tabular-nums text-card-foreground'
  return (
    <table aria-label={label} data-trades-table="" className={className ? `${tableClass} ${className}` : tableClass}>
      <thead className="sticky top-0 z-[1] bg-card">
        <tr className="border-b border-border text-muted-foreground">
          <th scope="col" className="w-[32%] px-1.5 py-1 text-left font-medium">Time</th>
          <th scope="col" className="w-[28%] px-1.5 py-1 text-right font-medium">Price</th>
          <th scope="col" className="w-[24%] px-1.5 py-1 text-right font-medium">Quantity</th>
          <th scope="col" className="w-[16%] px-1.5 py-1 text-right font-medium">Side</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} data-trades-row="" className="border-b border-border/50 last:border-b-0">
            <td data-trades-cell="time" className="px-1.5 py-0.5 text-left tabular-nums">{row.time}</td>
            <td data-trades-cell="price" className="px-1.5 py-0.5 text-right tabular-nums">{row.price}</td>
            <td data-trades-cell="quantity" className="px-1.5 py-0.5 text-right tabular-nums">{row.quantity}</td>
            <td data-trades-cell="side" className={`px-1.5 py-0.5 text-right font-medium ${row.tone}`}>{row.side}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
