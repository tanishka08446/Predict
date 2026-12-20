import { useState } from 'react'
import { AlertCircle, Check, LoaderCircle, ShoppingCart, X } from 'lucide-react'

export default function RecordSaleModal({ products, onClose, onRecorded }) {
  const [productId, setProductId] = useState(products[0]?.id ? String(products[0].id) : '')
  const [units, setUnits] = useState('1')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/sales', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product_id: Number(productId), units_sold: Number(units) }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.detail || 'Could not record this sale.')
      const dashboardResponse = await fetch('/api/dashboard', { credentials: 'include' })
      if (!dashboardResponse.ok) throw new Error('Sale recorded. Refresh the dashboard to see the latest stock.')
      await onRecorded({ sale: result, dashboard: await dashboardResponse.json() })
    } catch (cause) {
      setError(cause.message || 'Could not record this sale. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/55 p-3 backdrop-blur-sm sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <section role="dialog" aria-modal="true" aria-labelledby="record-sale-title" className="my-auto w-full max-w-[460px] overflow-hidden rounded-3xl border border-line bg-panel shadow-2xl">
      <header className="flex items-start justify-between border-b border-line px-5 py-4 sm:px-6"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"><ShoppingCart size={18} /></span><div><h2 id="record-sale-title" className="text-sm font-semibold text-main">Record a sale</h2><p className="mt-1 text-[10px] text-muted">Updates stock and demand forecasts immediately.</p></div></div><button type="button" className="icon-button" aria-label="Close dialog" onClick={onClose} disabled={busy}><X size={15} /></button></header>
      <form onSubmit={submit} className="space-y-4 p-5 sm:p-6"><label className="block space-y-1.5"><span className="text-[10px] font-semibold text-main">Product</span><select required value={productId} onChange={(event) => setProductId(event.target.value)} className="control h-11 w-full px-3 text-xs">{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>)}</select></label><label className="block space-y-1.5"><span className="text-[10px] font-semibold text-main">Units sold</span><input type="number" min="1" step="1" required value={units} onChange={(event) => setUnits(event.target.value)} className="control h-11 w-full px-3 text-xs" /></label>{error && <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-500/20 bg-red-500/5 p-3 text-[10px] text-red-700 dark:text-red-300"><AlertCircle size={14} className="shrink-0" />{error}</p>}<div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end"><button type="button" onClick={onClose} disabled={busy} className="h-10 rounded-xl border border-line px-4 text-[10px] font-semibold text-muted hover:bg-subtle">Cancel</button><button type="submit" disabled={busy || !productId} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-forest px-4 text-[10px] font-semibold text-white hover:bg-forest-dark disabled:opacity-60">{busy ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}Record sale</button></div></form>
    </section>
  </div>
}
