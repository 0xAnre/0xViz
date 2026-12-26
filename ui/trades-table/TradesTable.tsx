/** Pure presentational bounded Trades Table; pre-formatted rows, semantic theme tokens only. */
export interface TradesTableRow { readonly key: string; readonly time: string; readonly price: string; readonly quantity: string; readonly side: string; readonly tone: string }
export interface TradesTableProps { rows: readonly TradesTableRow[]; label?: string; className?: string }
export function TradesTable({ rows, label = 'Latest live Trades', className }: TradesTableProps) {
  const tableClass = 'w-full table-fixed border-collapse text-xs tabular-nums text-card-foreground'
  return (
    <table aria-label={label} data-trades-table="" className={className ? `${tableClass} ${className}` : tableClass}>
      <thead className="sticky top-0 z-[1] bg-card">
        <tr className="border-b border-border text-muted-foreground">
          <th scope="col" className="h-7 w-[32%] px-2 text-left text-xs font-medium">Time</th>
          <th scope="col" className="h-7 w-[28%] px-2 text-right text-xs font-medium">Price</th>
          <th scope="col" className="h-7 w-[24%] px-2 text-right text-xs font-medium">Quantity</th>
          <th scope="col" className="h-7 w-[16%] px-2 text-right text-xs font-medium">Side</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} data-trades-row="" className="border-b border-border/50 transition-colors last:border-b-0 hover:bg-muted/50">
            <td data-trades-cell="time" className="whitespace-nowrap px-2 py-1.5 text-left tabular-nums">{row.time}</td>
            <td data-trades-cell="price" className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{row.price}</td>
            <td data-trades-cell="quantity" className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{row.quantity}</td>
            <td data-trades-cell="side" className={`whitespace-nowrap px-2 py-1.5 text-right font-medium ${row.tone}`}>{row.side}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
