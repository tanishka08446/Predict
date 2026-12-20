import { useEffect, useMemo, useState } from 'react'
import { Activity, ArrowDownLeft, ArrowUpRight, Boxes, CalendarClock, Download, FileClock, Leaf, LoaderCircle, Search, Trash2, X } from 'lucide-react'
import { useCurrency } from './context/CurrencyContext.jsx'

const dateTime = (value) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
const actions = [
  ['ALL', 'All Activity'], ['STOCK_ADDED', 'Stock In'], ['SALE_RECORDED', 'Sales'],
  ['MARKDOWN_APPLIED', 'Markdowns'], ['BATCH_EXPIRED_DISPOSED', 'Disposals'],
  ['BATCH_DELETED', 'Deletions'],
]
const actionStyle = {
  STOCK_ADDED: ['Stock received', 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300', Boxes],
  SALE_RECORDED: ['Sale recorded', 'bg-sky-500/10 text-sky-700 dark:text-sky-300', ArrowUpRight],
  MARKDOWN_APPLIED: ['Markdown applied', 'bg-amber-500/10 text-amber-700 dark:text-amber-300', Leaf],
  BATCH_EXPIRED_DISPOSED: ['Expired stock disposed', 'bg-red-500/10 text-red-700 dark:text-red-300', Trash2],
  BATCH_DELETED: ['Batch deleted', 'bg-red-500/10 text-red-700 dark:text-red-300', Trash2],
  TEMP_ALERT_LOGGED: ['Temperature alert', 'bg-orange-500/10 text-orange-700 dark:text-orange-300', Activity],
}

export default function HistoryPage({ onBack }) {
  const { formatCurrency } = useCurrency()
  const [filter, setFilter] = useState('ALL')
  const [range, setRange] = useState('30d')
  const [search, setSearch] = useState('')
  const [data, setData] = useState({ items: [], summary: {} })
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    setBusy(true)
    const params = new URLSearchParams({ date_range: range })
    if (filter !== 'ALL') params.set('action_type', filter)
    if (search.trim()) params.set('search', search.trim())
    fetch(`/api/history?${params}`, { credentials: 'include', cache: 'no-store' })
      .then(async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.detail || 'Could not load history.'); return result })
      .then((result) => { if (!cancelled) { setData(result); setError('') } })
      .catch((cause) => { if (!cancelled) setError(cause.message || 'History is unavailable.') })
      .finally(() => { if (!cancelled) setBusy(false) })
    return () => { cancelled = true }
  }, [filter, range, search])

  const summary = data.summary || {}
  const metrics = useMemo(() => [
    ['Total Sales Logged', `${Number(summary.total_sales_logged || 0).toLocaleString()} units`, Activity],
    ['Units Marked Down', `${Number(summary.units_marked_down || 0).toLocaleString()} units`, Leaf],
    ['Waste Prevented', formatCurrency(summary.waste_prevented), Boxes],
    ['Disposed Expired Units', `${Number(summary.disposed_expired_units || 0).toLocaleString()} units`, Trash2],
  ], [formatCurrency, summary])
  const exportUrl = `/api/history/export?${new URLSearchParams({ date_range: range, ...(filter !== 'ALL' ? { action_type: filter } : {}), ...(search.trim() ? { search: search.trim() } : {}) })}`
  const exportHistory = async (event) => {
    event.preventDefault()
    try {
      const response = await fetch(exportUrl, { credentials: 'include' })
      if (!response.ok) throw new Error('History export is unavailable.')
      const file = await response.blob()
      const link = document.createElement('a')
      link.href = URL.createObjectURL(file)
      link.download = 'freshstock-history.csv'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    } catch (cause) { setError(cause.message || 'History export is unavailable.') }
  }

  return <div className="fixed inset-0 z-40 overflow-y-auto bg-canvas text-main">
    <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-panel/95 px-4 py-4 backdrop-blur-xl sm:px-8"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-forest/10 text-forest dark:text-accent"><FileClock size={18} /></span><div><h1 className="text-base font-semibold">History &amp; Audit Log</h1><p className="mt-0.5 text-[10px] text-muted">A timestamped record of store activity and shift handoffs.</p></div></div><button onClick={onBack} className="control inline-flex h-9 items-center gap-2 px-3 text-xs font-semibold"><X size={14} />Back to inventory</button></header>
    <main className="mx-auto max-w-[1440px] space-y-5 p-4 pb-28 sm:p-8 sm:pb-10">
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">{metrics.map(([label, value, Icon]) => <article key={label} className="panel p-4"><div className="flex items-center justify-between gap-2"><p className="text-[10px] font-medium text-muted">{label}</p><span className="grid h-8 w-8 place-items-center rounded-lg bg-forest/10 text-forest dark:text-accent"><Icon size={15} /></span></div><p className="mt-3 text-xl font-semibold tabular-nums">{value}</p></article>)}</section>
      <section className="panel overflow-hidden"><div className="flex flex-col gap-3 border-b border-line p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-semibold">Shift activity</h2><p className="mt-1 text-[10px] text-muted">Newest actions first · staff and inventory changes are recorded from this store.</p></div><a href={exportUrl} onClick={exportHistory} className="control inline-flex h-9 items-center gap-2 px-3 text-[10px] font-semibold" download><Download size={13} />Export CSV</a></div><div className="flex flex-wrap items-center gap-2"><div className="flex flex-1 flex-wrap gap-1.5">{actions.map(([key, label]) => <button key={key} onClick={() => setFilter(key)} className={`rounded-full px-3 py-1.5 text-[9px] font-semibold transition ${filter === key ? 'bg-forest text-white' : 'bg-subtle text-muted hover:text-main'}`}>{label}</button>)}</div><label className="relative min-w-[200px] flex-1 sm:max-w-[280px]"><Search size={13} className="absolute left-3 top-2.5 text-muted" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search product or SKU" className="control h-9 w-full pl-9 pr-3 text-[10px]" /></label><select value={range} onChange={(e) => setRange(e.target.value)} aria-label="History date range" className="control h-9 px-3 text-[10px]"><option value="today">Today</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="90d">Last 90 days</option><option value="all">All time</option></select></div></div>
        {error && <p role="alert" className="m-4 rounded-xl bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">{error}</p>}
        {busy ? <div className="flex items-center justify-center gap-2 p-12 text-xs text-muted"><LoaderCircle size={15} className="animate-spin" />Loading store history…</div> : data.items.length ? <div className="divide-y divide-line">{data.items.map((item) => { const [label, color, Icon] = actionStyle[item.action_type] || ['Store action', 'bg-subtle text-muted', CalendarClock]; const delta = Number(item.quantity_delta) || 0; const financialImpact = Number(item.financial_impact) || 0; return <article key={item.id} className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-5"><div className="flex min-w-0 items-start gap-3"><span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${color}`}><Icon size={15} /></span><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="text-xs font-semibold">{label}</p><span className="rounded-full bg-subtle px-2 py-0.5 text-[8px] font-semibold text-muted">{item.staff_name}</span></div><p className="mt-1 truncate text-[10px] text-muted">{item.product_name} · {item.sku}{item.batch_id ? ` · Batch #${item.batch_id}` : ''}</p><p className="mt-1 text-[9px] leading-relaxed text-muted">{item.details}</p></div></div><div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end"><span className={`inline-flex items-center gap-1 text-[10px] font-semibold tabular-nums ${delta > 0 ? 'text-emerald-700 dark:text-emerald-300' : delta < 0 ? 'text-muted' : 'text-muted'}`}>{delta > 0 ? <ArrowDownLeft size={12} /> : delta < 0 ? <ArrowUpRight size={12} /> : null}{delta > 0 ? '+' : ''}{delta} units</span>{financialImpact !== 0 && <span className="text-[9px] font-medium tabular-nums text-muted">{formatCurrency(financialImpact)}</span>}<time className="text-[9px] text-muted" dateTime={item.timestamp}>{dateTime(item.timestamp)}</time></div></article> })}</div> : <div className="px-6 py-16 text-center"><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-subtle text-muted"><FileClock size={20} /></span><h3 className="mt-4 text-sm font-semibold">No activity in this view</h3><p className="mt-1 text-[10px] text-muted">New shipments, sales, mark downs, and disposals will show here as they happen.</p></div>}
      </section>
      <section className="grid gap-3 md:grid-cols-3"><article className="panel p-5"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#e0eee4] text-emerald-800 dark:bg-[#30463e] dark:text-emerald-300"><Boxes size={16} /></span><h3 className="mt-3 text-xs font-semibold">Track each shift</h3><p className="mt-1 text-[10px] leading-relaxed text-muted">Use the date range and activity filters to review stock received, sales, markdowns, and disposals.</p></article><article className="panel p-5"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#ffe5d1] text-orange-800 dark:bg-[#513b35] dark:text-orange-300"><Activity size={16} /></span><h3 className="mt-3 text-xs font-semibold">Follow the stock change</h3><p className="mt-1 text-[10px] leading-relaxed text-muted">Each entry shows the product, batch, quantity movement, staff member, time, and recorded financial impact.</p></article><article className="panel p-5"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#e7daf3] text-violet-800 dark:bg-[#46364c] dark:text-violet-300"><Download size={16} /></span><h3 className="mt-3 text-xs font-semibold">Prepare a handoff</h3><p className="mt-1 text-[10px] leading-relaxed text-muted">Export the filtered activity as a CSV for reconciliation or sharing with the next shift.</p></article></section>
    </main>
  </div>
}
