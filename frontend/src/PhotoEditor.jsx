import { useState } from 'react'
import { Camera, ImagePlus, X } from 'lucide-react'

async function preparePhoto(file) {
  if (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) throw new Error('Choose an image under 5 MB.')
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', .8))
    if (!blob) throw new Error('Could not prepare this photo.')
    return new File([blob], 'product.jpg', { type: 'image/jpeg' })
  } finally { bitmap.close() }
}

export default function PhotoEditor({ product, onClose, onSaved }) {
  const [url, setUrl] = useState(product.image_url?.startsWith('http') ? product.image_url : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async (file) => {
    setBusy(true); setError('')
    try {
      let options = { method: 'POST', credentials: 'include' }
      if (file) {
        const body = new FormData(); body.append('image', await preparePhoto(file)); options.body = body
      } else {
        options.headers = { 'Content-Type': 'application/json' }; options.body = JSON.stringify({ image_url: url.trim() })
      }
      const response = await fetch('/api/products/' + product.id + '/photo', options)
      const result = await response.json()
      if (!response.ok) throw new Error(result.detail || 'Could not save photo.')
      onSaved(result); onClose()
    } catch (cause) { setError(cause.message || 'Could not save photo.') } finally { setBusy(false) }
  }
  return <div className="fixed inset-0 z-[70] grid place-items-center bg-black/40 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose() }}>
    <section role="dialog" aria-modal="true" aria-labelledby="photo-title" className="w-full max-w-md rounded-2xl border border-[#C6A77D] bg-[#F4F3EF] p-5 text-[#2C2E2B] shadow-xl">
      <div className="flex items-start justify-between"><div><h2 id="photo-title" className="text-lg font-semibold">Change photo</h2><p className="mt-1 text-xs">{product.name || product.product_name} · {product.sku}</p></div><button aria-label="Close" onClick={onClose} disabled={busy}><X size={19}/></button></div>
      <form className="mt-5 space-y-3" onSubmit={(e) => { e.preventDefault(); save() }}>
        <label className="block text-xs font-semibold">Image URL<input required type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." className="mt-1.5 h-11 w-full rounded-xl border border-[#C6A77D] bg-white px-3 text-sm text-[#2C2E2B]"/></label>
        <button disabled={busy || !url.trim()} className="rounded-xl bg-[#3F6A3B] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">Save URL</button>
      </form>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-[#C6A77D] pt-4">{[[true,'Snap photo',Camera],[false,'Upload photo',ImagePlus]].map(([capture,label,Icon]) => <label key={label} className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#C6A77D] px-3 py-2.5 text-xs font-semibold"><Icon size={16}/>{label}<input type="file" accept="image/*" capture={capture ? 'environment' : undefined} disabled={busy} className="sr-only" onChange={(e) => { const file=e.target.files?.[0]; if (file) save(file); e.target.value='' }}/></label>)}</div>
      {busy && <p role="status" className="mt-3 text-xs">Saving photo…</p>}
      {error && <p role="alert" className="mt-3 text-xs text-red-700">{error}</p>}
    </section>
  </div>
}
