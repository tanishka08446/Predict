import { Area, Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useId } from 'react'

const dateLabel = (value) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(`${value}T12:00:00`))
const emptyMessages = {
  empty: ['No batch selected', 'Receive stock to see a sales forecast.'],
  out: ['Out of stock', 'This batch has no units available to sell. Select an in-stock batch to view its forecast.'],
  expired: ['Selling window closed', 'This batch has passed its effective expiry. Review it for disposal or select an in-stock batch.'],
  unassessed: ['Sales history needed', 'Record sales or import a demand baseline to estimate sell-through for this batch.'],
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-line bg-panel/85 px-3 py-2.5 shadow-xl backdrop-blur-xl">
      <p className="mb-2 text-[10px] font-semibold text-main">{dateLabel(label)}</p>
      {payload.map((item) => <p key={item.dataKey} className="mb-1 flex justify-between gap-5 text-[10px] text-muted"><span>{item.name}</span><strong className="text-main">{Number(item.value).toFixed(1)} units</strong></p>)}
    </div>
  )
}

export default function ForecastChart({ data, emptyState }) {
  const gradientId = `remaining-stock-${useId().replace(/:/g, '')}`
  if (!data?.length) {
    const [title, description] = emptyMessages[emptyState] || emptyMessages.unassessed
    return <div className="grid h-full place-items-center rounded-xl border border-dashed border-line bg-subtle/30 px-6 text-center"><div><p className="text-xs font-semibold text-main">{title}</p><p className="mt-1 max-w-xs text-[11px] leading-relaxed text-muted">{description}</p></div></div>
  }
  const singleDay = data.length === 1
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ top: 8, right: 8, left: -17, bottom: 0 }}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-remaining)" stopOpacity={0.28} />
            <stop offset="95%" stopColor="var(--chart-remaining)" stopOpacity={0.015} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="4 5" vertical={false} />
        <XAxis dataKey="date" tickFormatter={dateLabel} axisLine={false} tickLine={false} tick={{ fill: 'var(--chart-muted)', fontSize: 10 }} dy={8} minTickGap={18} interval="preserveStartEnd" />
        <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--chart-muted)', fontSize: 9 }} width={42} allowDecimals={false} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--chart-hover)' }} />
        <Legend iconType="circle" iconSize={7} wrapperStyle={{ color: 'var(--chart-muted)', fontSize: '10px', paddingTop: '10px' }} />
        <Bar dataKey="demand" name="Predicted demand" fill="var(--chart-demand)" radius={[6, 6, 0, 0]} maxBarSize={26} />
        {singleDay
          ? <Bar dataKey="remaining" name="End-of-day remaining stock" fill="var(--chart-remaining)" radius={[6, 6, 0, 0]} maxBarSize={26} />
          : <Area dataKey="remaining" name="End-of-day remaining stock" type="monotone" stroke="var(--chart-remaining)" strokeWidth={2.5} fill={`url(#${gradientId})`} dot={{ r: 3, fill: 'var(--chart-remaining)', strokeWidth: 0 }} activeDot={{ r: 5 }} />}
        <Line dataKey="startingStock" name="Starting batch stock" type="linear" stroke="var(--chart-muted)" strokeDasharray="5 4" strokeWidth={1.5} dot={singleDay ? { r: 4 } : false} activeDot={false} />
      </ComposedChart>
    </ResponsiveContainer>
  )
}
