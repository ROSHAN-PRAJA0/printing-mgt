export interface BarDatum {
  label: string
  value: number
  displayValue: string
  tone?: 'gold' | 'navy' | 'green' | 'amber'
}

/**
 * Lightweight, responsive horizontal bar chart for Reports.
 */
export function ReportBarChart({ items, emptyText = 'No chart data' }: { items: BarDatum[]; emptyText?: string }) {
  if (!items.length) return <p className="muted small panel-body">{emptyText}</p>
  const max = Math.max(...items.map((item) => Math.max(0, item.value)), 1)
  return (
    <div className="bar-chart panel-body">
      {items.map((item) => {
        const pct = Math.max(0, Math.min(100, Math.round((Math.max(0, item.value) / max) * 100)))
        return (
          <div className="bar-chart-row" key={item.label}>
            <div className="bar-chart-meta">
              <span className="bar-chart-label">{item.label}</span>
              <strong className="bar-chart-value">{item.displayValue}</strong>
            </div>
            <div className="bar-chart-track" aria-hidden="true">
              <div
                className={'bar-chart-fill tone-' + (item.tone ?? 'gold')}
                style={{ width: pct + '%' }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}
