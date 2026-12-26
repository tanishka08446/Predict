import { useCallback, useEffect, useState } from 'react'
import { Check, Clock3, PackageCheck, RefreshCw, X } from 'lucide-react'

const steps = ['RECEIVED', 'PREPARING', 'READY', 'COLLECTED']
const labels = { RECEIVED: 'Received', PREPARING: 'Preparing', READY: 'Ready for pickup', COLLECTED: 'Collected', CANCELLED: 'Cancelled', EXPIRED: 'Expired' }
const time = (value) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—'

export default function PickupQueue({ onClose }) {
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    setLoading(true); setError('')
    try { const response = await fetch('/api/pickup-orders', { credentials: 'include' }); const data = await response.json(); if (!response.ok) throw new Error(data.detail || 'Could not load pickup queue.'); setOrders(data.orders || []) }
    catch (cause) { setError(cause.message) } finally { setLoading(false) }
  }, [])
  useEffect(() => { load() }, [load])
  const update = async (order, status) => {
    setBusy(order.code); setError('')
    try {
      const collect = status === 'COLLECTED'
      const response = await fetch(`/api/pickup-orders/${order.code}${collect ? '/collect' : ''}`, { method: collect ? 'POST' : 'PATCH', credentials: 'include', headers: collect ? undefined : { 'Content-Type': 'application/json' }, body: collect ? undefined : JSON.stringify({ status }) })
      const data = await response.json(); if (!response.ok) throw new Error(data.detail || 'Could not update this order.')
      setOrders((items) => items.map((item) => item.code === order.code ? data : item))
    } catch (cause) { setError(cause.message) } finally { setBusy('') }
  }
  return <div className="fixed inset-0 z-[65] bg-slate-950/45 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section role="dialog" aria-modal="true" aria-label="Pickup queue" className="ml-auto flex h-full w-full max-w-xl flex-col border-l border-line bg-panel shadow-2xl">
      <header className="flex items-center justify-between border-b border-line px-5 py-4"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-forest/10 text-forest"><PackageCheck size={19}/></span><div><h2 className="font-semibold">Pickup queue</h2><p className="text-xs text-muted">Move customer reservations through the store</p></div></div><div className="flex gap-2"><button onClick={load} className="icon-button" aria-label="Refresh queue"><RefreshCw size={15}/></button><button onClick={onClose} className="icon-button" aria-label="Close"><X size={16}/></button></div></header>
      <div className="flex-1 space-y-3 overflow-y-auto p-5">
        {error && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-700">{error}</p>}
        {loading ? <p className="text-sm text-muted">Loading pickup orders…</p> : !orders.length ? <div className="rounded-2xl border border-dashed border-line p-8 text-center text-sm text-muted"><PackageCheck className="mx-auto mb-2"/>No pickup orders yet.</div> : orders.map((order) => {
          const index = steps.indexOf(order.status)
          const next = order.status === 'RECEIVED' ? 'PREPARING' : order.status === 'PREPARING' ? 'READY' : order.status === 'READY' ? 'COLLECTED' : ''
          return <article key={order.code} className="rounded-2xl border border-line p-4">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{order.customer_name || 'Customer'} · <span className="font-mono">{order.code}</span></p><p className="mt-1 text-xs text-muted">{order.customer_email || 'Customer pickup'} · Hold until {time(order.expires_at)}</p></div><span className="rounded-full bg-forest/10 px-2.5 py-1 text-[11px] font-semibold text-forest">{labels[order.status] || order.status}</span></div>
            <p className="mt-3 text-xs text-main">{(order.items || []).map((item) => `${item.name} × ${item.quantity}`).join(' · ')}</p>
            <div className="mt-3 flex items-center gap-1">{steps.map((step, i) => <span key={step} title={labels[step]} className={`h-1.5 flex-1 rounded-full ${i <= index ? 'bg-emerald-500' : 'bg-subtle'}`}/>)}</div>
            {next && <button disabled={busy === order.code} onClick={() => update(order, next)} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-forest px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{next === 'COLLECTED' ? <Check size={14}/> : <Clock3 size={14}/ >}{busy === order.code ? 'Saving…' : next === 'PREPARING' ? 'Start preparing' : next === 'READY' ? 'Ready for pickup' : 'Mark collected'}</button>}
          </article>
        })}
      </div>
    </section>
  </div>
}
