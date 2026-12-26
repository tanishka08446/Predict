import { useState } from 'react'
import { ArrowDownUp, X } from 'lucide-react'

export default function StockAdjustmentModal({ batch, onClose, onUpdated }) {
  const [delta, setDelta] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const response = await fetch(`/api/batches/${batch.id}/adjust`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ delta: Number(delta), reason }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.detail || 'Could not adjust stock.')
      onUpdated(result.dashboard)
    } catch (cause) { setError(cause.message) } finally { setBusy(false) }
  }
  return <div className="fixed inset-0 z-[70] grid place-items-center bg-slate-950/45 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="adjust-stock-title" className="w-full max-w-md rounded-2xl border border-line bg-panel p-5 shadow-2xl">
      <header className="mb-4 flex items-start justify-between gap-3"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-forest/10 text-forest"><ArrowDownUp size={18}/></span><div><h2 id="adjust-stock-title" className="text-base font-semibold">Adjust stock</h2><p className="text-xs text-muted">{batch.product_name} · Batch #{batch.id} · currently {batch.quantity} units</p></div></div><button type="button" onClick={onClose} className="icon-button" aria-label="Close"><X size={16}/></button></header>
      <label className="mb-3 block text-xs font-medium">Unit change <span className="text-muted">(use + to add, − to remove)</span><input required type="number" step="1" value={delta} onChange={(event) => setDelta(event.target.value)} placeholder="e.g. 12 or -3" className="control mt-1.5 h-11 w-full px-3"/></label>
      <label className="block text-xs font-medium">Reason<input required minLength="3" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Damaged, found extra stock, count correction…" className="control mt-1.5 h-11 w-full px-3"/></label>
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-500/10 p-3 text-xs text-red-700">{error}</p>}
      <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={onClose} className="control px-4 py-2 text-xs">Cancel</button><button disabled={busy || !delta || !reason.trim()} className="rounded-xl bg-forest px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Save adjustment'}</button></div>
    </form>
  </div>
}
