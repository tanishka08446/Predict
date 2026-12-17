import { useRef, useState } from 'react'
import { AlertCircle, Check, ImagePlus, LoaderCircle, PackagePlus, ScanLine, UploadCloud, X } from 'lucide-react'
import { useCurrency } from './context/CurrencyContext.jsx'

const today = () => new Date().toISOString().slice(0, 10)

export default function AddStockModal({ products, onClose, onCreated }) {
  const { currency, formatCurrency } = useCurrency()
  const fileInput = useRef(null)
  const [productOptions, setProductOptions] = useState(products)
  const [productId, setProductId] = useState(products[0]?.id ? String(products[0].id) : '')
  const [productSearch, setProductSearch] = useState(products[0]?.name || '')
  const [quantity, setQuantity] = useState('')
  const [expiry, setExpiry] = useState('')
  const [temperature, setTemperature] = useState(products[0]?.optimal_temp ?? '')
  const [scannedBatch, setScannedBatch] = useState('')
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [newProduct, setNewProduct] = useState(!products.length)
  const [productName, setProductName] = useState('')
  const [sku, setSku] = useState('')
  const [category, setCategory] = useState('Grocery')
  const [basePrice, setBasePrice] = useState('')
  const [optimalTemp, setOptimalTemp] = useState('4')

  const selectedProduct = productOptions.find((product) => String(product.id) === productId)

  const chooseProduct = (value) => {
    setNewProduct(false)
    setProductId(value)
    const product = productOptions.find((item) => String(item.id) === value)
    if (product) { setTemperature(product.optimal_temp); setProductSearch(product.name) }
  }

  const startNewProduct = () => {
    setNewProduct(true)
    setProductId('')
    setProductName(productSearch.trim())
    setError('')
  }

  const scanFile = async (file) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('Choose a product label image (JPEG, PNG, or another image format).')
      return
    }
    setBusy(true)
    setError('')
    try {
      const form = new FormData()
      form.append('file', file)
      const response = await fetch('/api/scan-label', { method: 'POST', credentials: 'include', body: form })
      const result = await response.json()
      if (!response.ok) throw new Error(result.detail || 'Could not scan this label.')

      if (result.quantity != null) setQuantity(String(result.quantity))
      if (result.expiry_date || result.printed_expiry) setExpiry(String(result.printed_expiry || result.expiry_date).slice(0, 10))
      if (result.batch_number) setScannedBatch(result.batch_number)
      if (result.recommended_storage_temp != null) setTemperature(String(result.recommended_storage_temp))
      if (result.product_name) {
        const normalizedName = result.product_name.toLowerCase().trim()
        const match = productOptions.find((product) => product.name.toLowerCase() === normalizedName)
          || productOptions.find((product) => normalizedName.includes(product.name.toLowerCase()) || product.name.toLowerCase().includes(normalizedName))
        if (match) chooseProduct(String(match.id))
        else { setNewProduct(true); setProductId(''); setProductName(result.product_name); if (result.sku) setSku(result.sku); setError(`Scanned “${result.product_name}”. Confirm its product details and unit price.`) }
      }
      if (result.sku && !result.product_name) setSku(result.sku)
      if (!result.quantity && !result.expiry_date && !result.product_name) {
        setError('No usable product, quantity, or expiry was found. You can fill the form manually.')
      }
    } catch (cause) {
      setError(cause.message || 'Label scanning failed. Please enter the batch details manually.')
    } finally {
      setBusy(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  const submit = async (event) => {
    event.preventDefault()
    if ((!productId && !newProduct) || (newProduct && (!productName.trim() || !sku.trim() || !category.trim() || basePrice === '')) || !quantity || !expiry || temperature === '') {
      setError('Complete each field before adding this batch.')
      return
    }
    setBusy(true)
    setError('')
    try {
      let resolvedProductId = productId
      if (newProduct) {
        const productResponse = await fetch('/api/products', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sku, name: productName, category, base_price: Number(basePrice), optimal_temp: Number(optimalTemp) }) })
        const createdProduct = await productResponse.json()
        if (!productResponse.ok) throw new Error(createdProduct.detail || 'Could not create this product.')
        resolvedProductId = String(createdProduct.id)
        setProductOptions((current) => [...current, createdProduct])
        setProductId(resolvedProductId)
        setNewProduct(false)
      }
      const response = await fetch('/api/batches', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_id: Number(resolvedProductId),
          quantity: Number(quantity),
          received_date: today(),
          printed_expiry: expiry,
          current_temp: Number(temperature),
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.detail || 'Could not add this batch.')
      await onCreated(result)
    } catch (cause) {
      setError(cause.message || 'Could not add this batch. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/55 p-3 backdrop-blur-sm sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <section role="dialog" aria-modal="true" aria-labelledby="add-stock-title" className="my-auto w-full max-w-[620px] overflow-hidden rounded-3xl border border-line bg-panel shadow-2xl">
      <header className="flex items-start justify-between border-b border-line px-5 py-4 sm:px-6">
        <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-forest/10 text-forest dark:text-emerald-300"><PackagePlus size={19} /></span><div><h2 id="add-stock-title" className="text-base font-semibold text-main">Add stock / scan label</h2><p className="mt-0.5 text-[11px] text-muted">Create a batch and recalculate its expiry risk.</p></div></div>
        <button type="button" className="icon-button" aria-label="Close dialog" onClick={onClose} disabled={busy}><X size={16} /></button>
      </header>

      <div className="space-y-5 p-5 sm:p-6">
        <div>
          <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.12em] text-muted"><ScanLine size={14} /> Auto-fill from product label</div>
          <button type="button" onClick={() => fileInput.current?.click()} onDragOver={(event) => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); scanFile(event.dataTransfer.files?.[0]) }} className={`flex min-h-[108px] w-full flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-4 text-center transition ${dragging ? 'border-forest bg-forest/10' : 'border-line bg-subtle/60 hover:border-forest/40 hover:bg-subtle'}`}>
            {busy ? <LoaderCircle className="mb-2 animate-spin text-forest" size={22} /> : <span className="mb-2 grid h-9 w-9 place-items-center rounded-xl bg-panel text-forest shadow-sm"><UploadCloud size={17} /></span>}
            <span className="text-xs font-semibold text-main">{dragging ? 'Drop the label image here' : 'Choose an image or drag it here'}</span>
            <span className="mt-1 text-[10px] text-muted">Product name, batch, quantity, and expiry are read automatically.</span>
          </button>
          <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(event) => scanFile(event.target.files?.[0])} />
          {scannedBatch && <p className="mt-2 flex items-center gap-1.5 text-[10px] text-emerald-700 dark:text-emerald-300"><Check size={12} /> Label batch number: {scannedBatch}</p>}
        </div>

        <div className="flex items-center gap-3 text-[9px] font-semibold uppercase tracking-[.14em] text-muted"><span className="h-px flex-1 bg-line" />Batch details<span className="h-px flex-1 bg-line" /></div>
        <form onSubmit={submit} className="grid gap-3.5 sm:grid-cols-2">
          {productOptions.length > 0 && (newProduct
            ? <div className="sm:col-span-2"><button type="button" onClick={() => { setNewProduct(false); setProductName(''); setProductSearch(''); setProductId('') }} className="text-[10px] font-semibold text-forest dark:text-emerald-300">← Choose an existing product instead</button><p className="mt-1 text-[9px] text-muted">Type a new product name below, then add its SKU, category, and price.</p></div>
            : <div className="space-y-2 sm:col-span-2"><label className="block space-y-1.5"><span className="text-[10px] font-semibold text-muted">Find a product by name or SKU</span><input value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Search products, or type a new name" className="control h-10 w-full px-3 text-xs" /></label><select required value={productId} onChange={(event) => chooseProduct(event.target.value)} className="control h-10 w-full px-3 text-xs"><option value="" disabled>Select an existing product</option>{productOptions.filter((product) => `${product.name} ${product.sku}`.toLowerCase().includes(productSearch.toLowerCase())).map((product) => <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>)}</select>{productSearch.trim() && !productOptions.some((product) => `${product.name} ${product.sku}`.toLowerCase() === productSearch.trim().toLowerCase()) && <button type="button" onClick={startNewProduct} className="inline-flex h-9 items-center rounded-lg border border-forest/20 bg-forest/5 px-3 text-[10px] font-semibold text-forest transition hover:bg-forest/10 dark:text-emerald-300">+ Create “{productSearch.trim()}” as a new product</button>}</div>)}
          {newProduct && <><label className="space-y-1.5"><span className="text-[10px] font-semibold text-muted">Product name</span><input required value={productName} onChange={(e) => setProductName(e.target.value)} placeholder="e.g. Fresh strawberries" className="control h-10 w-full px-3 text-xs" /></label><label className="space-y-1.5"><span className="text-[10px] font-semibold text-muted">SKU / item code</span><input required value={sku} onChange={(e) => setSku(e.target.value)} placeholder="e.g. FRU-105" className="control h-10 w-full px-3 text-xs" /></label><label className="space-y-1.5"><span className="text-[10px] font-semibold text-muted">Category</span><input required value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Dairy, produce, pharmacy…" className="control h-10 w-full px-3 text-xs" /></label><label className="space-y-1.5"><span className="text-[10px] font-semibold text-muted">Unit price ({currency})</span><input required min="0" step="0.01" type="number" value={basePrice} onChange={(e) => setBasePrice(e.target.value)} className="control h-10 w-full px-3 text-xs" /><span className="block text-[9px] text-muted">Preview: {formatCurrency(Number(basePrice) || 0)} per unit</span></label><label className="space-y-1.5"><span className="text-[10px] font-semibold text-muted">Target storage temp (°C)</span><input required step="0.1" type="number" value={optimalTemp} onChange={(e) => { setOptimalTemp(e.target.value); setTemperature(e.target.value) }} className="control h-10 w-full px-3 text-xs" /></label></>}
          <label className="space-y-1.5"><span className="text-[10px] font-semibold text-muted">Quantity (units)</span><input required min="1" step="1" type="number" value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder="e.g. 48" className="control h-10 w-full px-3 text-xs" /></label>
          <label className="space-y-1.5"><span className="text-[10px] font-semibold text-muted">Printed expiry</span><input required type="date" value={expiry} onChange={(event) => setExpiry(event.target.value)} className="control h-10 w-full px-3 text-xs" /></label>
          <label className="space-y-1.5 sm:col-span-2"><span className="text-[10px] font-semibold text-muted">Current storage temperature (°C)</span><div className="relative"><input required step="0.1" type="number" value={temperature} onChange={(event) => setTemperature(event.target.value)} className="control h-10 w-full px-3 pr-12 text-xs" /><span className="pointer-events-none absolute right-3 top-3 text-[10px] text-muted">°C {selectedProduct ? `· target ${selectedProduct.optimal_temp}°C` : ''}</span></div></label>
          {error && <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-500/10 px-3 py-2.5 text-[10px] leading-relaxed text-red-700 dark:text-red-300 sm:col-span-2"><AlertCircle size={14} className="mt-0.5 shrink-0" />{error}</p>}
          <div className="mt-1 flex justify-end gap-2 sm:col-span-2"><button type="button" disabled={busy} onClick={onClose} className="control h-10 px-4 text-xs font-semibold text-muted">Cancel</button><button type="submit" disabled={busy} className="inline-flex h-10 items-center gap-2 rounded-xl bg-forest px-4 text-xs font-semibold text-white transition hover:bg-forest-dark disabled:cursor-wait disabled:opacity-60">{busy ? <LoaderCircle size={14} className="animate-spin" /> : <ImagePlus size={14} />}{busy ? 'Working…' : 'Add batch'}</button></div>
        </form>
      </div>
    </section>
  </div>
}
