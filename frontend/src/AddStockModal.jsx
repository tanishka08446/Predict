import { useState } from 'react'
import { AlertCircle, LoaderCircle, PackagePlus, ScanLine, Search, X } from 'lucide-react'
import { useCurrency } from './context/CurrencyContext.jsx'

const today = () => new Date().toISOString().slice(0, 10)
const defaultStorageTemp = (category) => /pharma|medical|health|shopping|general/i.test(category) ? '20' : '4'

export default function AddStockModal({ products, onClose, onCreated, defaultCategory = 'Grocery' }) {
  const { currency, formatCurrency } = useCurrency()
  const [productOptions, setProductOptions] = useState(products)
  const [productId, setProductId] = useState(products[0]?.id ? String(products[0].id) : '')
  const [productSearch, setProductSearch] = useState(products[0]?.name || '')
  const [productListOpen, setProductListOpen] = useState(false)
  const [quantity, setQuantity] = useState('')
  const [expiry, setExpiry] = useState('')
  const [temperature, setTemperature] = useState(products[0]?.optimal_temp ?? defaultStorageTemp(defaultCategory))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [scanning, setScanning] = useState(false)
  const [scanNote, setScanNote] = useState('')
  const [newProduct, setNewProduct] = useState(!products.length)
  const [productName, setProductName] = useState('')
  const [sku, setSku] = useState('')
  const [category, setCategory] = useState(defaultCategory)
  const [basePrice, setBasePrice] = useState('')
  const [optimalTemp, setOptimalTemp] = useState(defaultStorageTemp(defaultCategory))
  const [packSize, setPackSize] = useState('')
  const [keyDetails, setKeyDetails] = useState('')

  const selectedProduct = productOptions.find((product) => String(product.id) === productId)

  const scanLabel = async (file) => {
    if (!file) return
    setScanning(true); setError(''); setScanNote('')
    try {
      if (!file.type.startsWith('image/') || file.size > 10 * 1024 * 1024) throw new Error('Choose an image under 10 MB.')
      let fields
      if (window.__FRESHSTOCK_LOCAL_MODE__) {
        const { readLabelInBrowser } = await import('./readLabelInBrowser.js')
        fields = await readLabelInBrowser(file)
      } else {
        const form = new FormData(); form.append('file', file)
        const response = await fetch('/api/scan-label', { method: 'POST', credentials: 'include', body: form })
        fields = await response.json()
        if (!response.ok) throw new Error(fields.detail || 'Label scan failed.')
      }
      const match = productOptions.find((p) => (fields.sku && p.sku.toLowerCase() === String(fields.sku).toLowerCase()) ||
        (fields.product_name && p.name.toLowerCase() === String(fields.product_name).toLowerCase()))
      if (match) { chooseProduct(String(match.id)) }
      else if (fields.product_name) { setNewProduct(true); setProductId(''); setProductName(fields.product_name); setSku(fields.sku || '') }
      if (fields.quantity) setQuantity(String(fields.quantity))
      if (fields.printed_expiry) setExpiry(fields.printed_expiry)
      if (fields.recommended_storage_temp != null && fields.recommended_storage_temp !== '') setTemperature(String(fields.recommended_storage_temp))
      setScanNote('Label read. Review all fields and complete any missing details before saving.')
    } catch (cause) { setError(cause.message || 'Could not read the label. Enter the details manually.') }
    finally { setScanning(false) }
  }

  const chooseProduct = (value) => {
    setNewProduct(false)
    setProductId(value)
    const product = productOptions.find((item) => String(item.id) === value)
    if (product) { setTemperature(product.optimal_temp); setProductSearch(product.name) }
    setProductListOpen(false)
  }

  const startNewProduct = () => {
    setNewProduct(true)
    setProductId('')
    setProductName(productSearch.trim())
    setOptimalTemp(defaultStorageTemp(defaultCategory))
    setTemperature(defaultStorageTemp(defaultCategory))
    setError('')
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
        const productResponse = await fetch('/api/products', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sku, name: productName, category, base_price: Number(basePrice), optimal_temp: Number(optimalTemp), pack_size: packSize, key_details: keyDetails }) })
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
        <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-forest/10 text-forest dark:text-accent"><PackagePlus size={19} /></span><div><h2 id="add-stock-title" className="text-base font-semibold text-main">Add stock</h2><p className="mt-0.5 text-[11px] text-muted">Enter the product and shipment details.</p></div></div>
        <button type="button" className="icon-button" aria-label="Close dialog" onClick={onClose} disabled={busy}><X size={16} /></button>
      </header>
      <div className="px-5 pt-4 sm:px-6">
        <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-line bg-subtle/50 p-3 text-xs font-semibold text-forest dark:text-accent">
          {scanning ? <LoaderCircle size={17} className="animate-spin"/> : <ScanLine size={17}/>}
          <span>{scanning ? 'Reading label…' : 'Scan product label'}<span className="mt-0.5 block text-[10px] font-normal text-muted">Choose an image up to 10 MB. Review extracted details before saving.</span></span>
          <input type="file" accept="image/*" disabled={scanning || busy} className="sr-only" onChange={(e) => { scanLabel(e.target.files?.[0]); e.target.value = '' }}/>
        </label>
        {scanNote && <p role="status" className="mt-2 text-xs text-muted">{scanNote}</p>}
      </div>

      <div className="space-y-5 p-5 sm:p-6">
        <div className="flex items-center gap-3 text-[9px] font-semibold uppercase tracking-[.14em] text-muted"><span className="h-px flex-1 bg-line" />Batch details<span className="h-px flex-1 bg-line" /></div>
        <form onSubmit={submit} className="grid gap-3.5 sm:grid-cols-2">
          {productOptions.length > 0 && (newProduct
            ? <div className="sm:col-span-2"><button type="button" onClick={() => { setNewProduct(false); setProductName(''); setProductSearch(''); setProductId(''); setProductListOpen(true) }} className="text-[10px] font-semibold text-forest dark:text-accent">← Choose an existing product</button><p className="mt-1 text-[9px] text-muted">Add the item code and storage details for this new product.</p></div>
            : <div className="relative space-y-1.5 sm:col-span-2"><label className="block space-y-1.5"><span className="text-[10px] font-semibold text-muted">Product</span><span className="relative block"><Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" /><input required={!productId} value={productSearch} onFocus={() => setProductListOpen(true)} onBlur={() => window.setTimeout(() => setProductListOpen(false), 120)} onChange={(event) => { setProductSearch(event.target.value); setProductId(''); setProductListOpen(true) }} placeholder="Type a product name or SKU" className="control h-11 w-full pl-9 pr-3 text-xs" autoComplete="off" aria-expanded={productListOpen} aria-controls="stock-product-options" /></span></label>{productListOpen && <div id="stock-product-options" role="listbox" className="absolute z-10 mt-1 max-h-52 w-full overflow-y-auto rounded-xl border border-line bg-panel p-1.5 shadow-xl">{productOptions.filter((product) => `${product.name} ${product.sku}`.toLowerCase().includes(productSearch.trim().toLowerCase())).map((product) => <button key={product.id} type="button" role="option" aria-selected={String(product.id) === productId} onMouseDown={(event) => event.preventDefault()} onClick={() => chooseProduct(String(product.id))} className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-xs text-main transition hover:bg-subtle"><span className="font-medium">{product.name}</span><span className="ml-3 shrink-0 text-[10px] text-muted">{product.sku}</span></button>)}{productSearch.trim() && !productOptions.some((product) => product.name.trim().toLowerCase() === productSearch.trim().toLowerCase()) && <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={startNewProduct} className="mt-1 flex w-full items-center rounded-lg border-t border-line px-3 py-2.5 text-left text-[10px] font-semibold text-forest hover:bg-forest/5 dark:text-emerald-300">+ Add “{productSearch.trim()}” as a new product</button>}{!productOptions.some((product) => `${product.name} ${product.sku}`.toLowerCase().includes(productSearch.trim().toLowerCase())) && !productSearch.trim() && <p className="px-3 py-2 text-[10px] text-muted">No products in this store yet. Type a name to add one.</p>}</div>}</div>)}
          {newProduct && <><label className="space-y-1.5"><span className="text-[10px] font-semibold text-muted">Product name</span><input required value={productName} onChange={(e) => setProductName(e.target.value)} placeholder="e.g. Fresh strawberries" className="control h-10 w-full px-3 text-xs" /></label><label className="space-y-1.5"><span className="text-[10px] font-semibold text-muted">SKU / item code</span><input required value={sku} onChange={(e) => setSku(e.target.value)} placeholder="e.g. FRU-105" className="control h-10 w-full px-3 text-xs" /></label><label className="space-y-1.5"><span className="text-[10px] font-semibold text-muted">Category</span><input required value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Dairy, produce, pharmacy…" className="control h-10 w-full px-3 text-xs" /></label><label className="space-y-1.5"><span className="text-[10px] font-semibold text-muted">Pack size / unit</span><input maxLength={80} value={packSize} onChange={(e) => setPackSize(e.target.value)} placeholder="500 g, 1 L, 10 tablets" className="control h-10 w-full px-3 text-xs" /></label><label className="space-y-1.5"><span className="text-[10px] font-semibold text-muted">Unit price ({currency})</span><input required min="0" step="0.01" type="number" value={basePrice} onChange={(e) => setBasePrice(e.target.value)} className="control h-10 w-full px-3 text-xs" /><span className="block text-[9px] text-muted">Preview: {formatCurrency(Number(basePrice) || 0)} per unit</span></label><label className="space-y-1.5"><span className="text-[10px] font-semibold text-muted">Target storage temp (°C)</span><input required step="0.1" type="number" value={optimalTemp} onChange={(e) => { setOptimalTemp(e.target.value); setTemperature(e.target.value) }} className="control h-10 w-full px-3 text-xs" /></label><label className="space-y-1.5 sm:col-span-2"><span className="text-[10px] font-semibold text-muted">Ingredients / key details</span><textarea rows={2} value={keyDetails} onChange={(e) => setKeyDetails(e.target.value)} placeholder="Ingredients, allergens, brand or product notes" className="control w-full px-3 py-2 text-xs" /></label></>}
          <label className="space-y-1.5"><span className="text-[10px] font-semibold text-muted">Quantity (units)</span><input required min="1" step="1" type="number" value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder="e.g. 48" className="control h-10 w-full px-3 text-xs" /></label>
          <label className="space-y-1.5"><span className="text-[10px] font-semibold text-muted">Printed expiry</span><input required type="date" value={expiry} onChange={(event) => setExpiry(event.target.value)} className="control h-10 w-full px-3 text-xs" /></label>
          <label className="space-y-1.5 sm:col-span-2"><span className="text-[10px] font-semibold text-muted">Current storage temperature (°C)</span><div className="relative"><input required step="0.1" type="number" value={temperature} onChange={(event) => setTemperature(event.target.value)} className="control h-10 w-full px-3 pr-12 text-xs" /><span className="pointer-events-none absolute right-3 top-3 text-[10px] text-muted">°C {selectedProduct ? `· target ${selectedProduct.optimal_temp}°C` : ''}</span></div></label>
          {error && <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-500/10 px-3 py-2.5 text-[10px] leading-relaxed text-red-700 dark:text-red-300 sm:col-span-2"><AlertCircle size={14} className="mt-0.5 shrink-0" />{error}</p>}
          <div className="mt-1 flex justify-end gap-2 sm:col-span-2"><button type="button" disabled={busy} onClick={onClose} className="control h-10 px-4 text-xs font-semibold text-muted">Cancel</button><button type="submit" disabled={busy} className="inline-flex h-10 items-center gap-2 rounded-xl bg-forest px-4 text-xs font-semibold text-white transition hover:bg-forest-dark disabled:cursor-wait disabled:opacity-60">{busy ? <LoaderCircle size={14} className="animate-spin" /> : <PackagePlus size={14} />}{busy ? 'Saving stock…' : 'Add batch'}</button></div>
        </form>
      </div>
    </section>
  </div>
}
