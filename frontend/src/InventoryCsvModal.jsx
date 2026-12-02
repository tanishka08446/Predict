import { useRef, useState } from 'react'
import { AlertCircle, Check, FileSpreadsheet, LoaderCircle, UploadCloud, X } from 'lucide-react'

export default function InventoryCsvModal({ onClose, onImported }) {
  const inputRef = useRef(null)
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    if (!file) return setError('Choose an inventory CSV file first.')
    setBusy(true)
    setError('')
    try {
      const form = new FormData()
      form.append('file', file)
      const response = await fetch('/api/import-inventory-csv', { method: 'POST', credentials: 'include', body: form })
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || 'CSV import failed.')
      await onImported(data)
    } catch (cause) {
      setError(cause.message || 'CSV import failed.')
    } finally { setBusy(false) }
  }

  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/55 p-3 backdrop-blur-sm sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose() }}>
    <section role="dialog" aria-modal="true" aria-labelledby="csv-title" className="my-auto w-full max-w-lg rounded-3xl border border-line bg-panel p-5 shadow-2xl sm:p-6">
      <header className="flex items-start justify-between"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"><FileSpreadsheet size={18} /></span><div><h2 id="csv-title" className="text-sm font-semibold text-main">Import inventory CSV</h2><p className="mt-1 text-[10px] text-muted">Each row adds one received batch.</p></div></div><button onClick={onClose} disabled={busy} className="icon-button" aria-label="Close import"><X size={15} /></button></header>
      <button type="button" onClick={() => inputRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); setFile(e.dataTransfer.files?.[0] || null) }} className="mt-5 flex min-h-36 w-full flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-subtle/50 p-5 text-center hover:border-forest/30"><UploadCloud size={22} className="mb-2 text-forest dark:text-emerald-300" /><span className="text-xs font-semibold text-main">{file?.name || 'Choose a CSV or drop it here'}</span><span className="mt-1 text-[10px] text-muted">Maximum file size: 5 MB</span></button>
      <input ref={inputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
      <div className="mt-4 rounded-xl bg-subtle p-3 text-[10px] leading-relaxed text-muted"><strong className="text-main">Required columns:</strong> sku, product_name, category, base_price, quantity, printed_expiry.<br /><strong className="text-main">Optional:</strong> optimal_temp, current_temp, received_date. Existing SKU rows add new batches to that product.<br /><a className="mt-2 inline-block font-semibold text-forest underline dark:text-emerald-300" download="freshstock-inventory-template.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent('sku,product_name,category,base_price,optimal_temp,quantity,printed_expiry,current_temp,received_date\n')}`}>Download blank CSV template</a></div>
      {error && <p role="alert" className="mt-3 flex gap-2 rounded-xl bg-red-500/10 p-3 text-[10px] text-red-700 dark:text-red-300"><AlertCircle size={14} />{error}</p>}
      <div className="mt-5 flex justify-end gap-2"><button onClick={onClose} disabled={busy} className="control h-10 px-4 text-xs font-semibold text-muted">Cancel</button><button onClick={submit} disabled={busy || !file} className="inline-flex h-10 items-center gap-2 rounded-xl bg-forest px-4 text-xs font-semibold text-white disabled:opacity-50">{busy ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}{busy ? 'Importing…' : 'Import batches'}</button></div>
    </section>
  </div>
}
