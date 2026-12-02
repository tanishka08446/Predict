import { Area, Bar, CartesianGrid, ComposedChart, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-line bg-panel/85 px-3 py-2.5 shadow-xl backdrop-blur-xl">
      <p className="mb-2 text-[10px] font-semibold text-main">{label}</p>
      {payload.map((item) => <p key={item.dataKey} className="mb-1 flex justify-between gap-5 text-[10px] text-muted"><span>{item.name}</span><strong className="text-main">{Number(item.value).toFixed(1)} units</strong></p>)}
    </div>
  )
}

export default function ForecastChart({ data }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ top: 8, right: 8, left: -17, bottom: 0 }}>
        <defs>
          <linearGradient id="remainingStockFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-remaining)" stopOpacity={0.28} />
            <stop offset="95%" stopColor="var(--chart-remaining)" stopOpacity={0.015} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="4 5" vertical={false} />
        <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: 'var(--chart-muted)', fontSize: 9 }} dy={8} />
        <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--chart-muted)', fontSize: 9 }} width={42} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--chart-hover)' }} />
        <Legend iconType="circle" iconSize={7} wrapperStyle={{ color: 'var(--chart-muted)', fontSize: '10px', paddingTop: '10px' }} />
        <Bar dataKey="demand" name="Predicted demand" fill="var(--chart-demand)" radius={[6, 6, 0, 0]} maxBarSize={26} />
        <Area dataKey="remaining" name="End-of-day remaining stock" type="monotone" stroke="var(--chart-remaining)" strokeWidth={2.5} fill="url(#remainingStockFill)" dot={{ r: 3, fill: 'var(--chart-remaining)', strokeWidth: 0 }} activeDot={{ r: 5 }} />
      </ComposedChart>
    </ResponsiveContainer>
  )
}
