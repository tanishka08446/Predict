import { useMemo, useState } from 'react'
import { ArrowRight, Minus, Plus, ShoppingBag, ShoppingCart, Trash2 } from 'lucide-react'

const hubTerms = {
  grocery: /fruit|vegetable|produce|dairy|milk|meat|bakery|grocery|food|snack|beverage|dry fruit|nut|grain|spice|frozen|ghee|strawberr|grape/i,
  medical: /pharma|medicine|medical|health|drug|tablet|caplet|capsule|insulin|amoxicillin|antibiotic|pain relief|fever|cold|cough|allergy|digestive|gut health|vitamin|supplement|chronic care|diabetes|heart|eye care|ear care|skin care|first aid|injectable|bandage/i,
}

export function hubForProduct(product) {
  if (/^(MED|PHR)-/i.test(product.sku || '')) return 'medical'
  const text = `${product.category || ''} ${product.name || ''} ${product.sku || ''}`
  if (hubTerms.medical.test(text)) return 'medical'
  if (hubTerms.grocery.test(text)) return 'grocery'
  return 'shopping'
}

const money = (amount, formatCurrency) => formatCurrency(Number(amount) || 0)

export default function Storefront({ hub, products, batches, formatCurrency, onPurchase, onImported }) {
  const [cart, setCart] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [importBusy, setImportBusy] = useState(false)
  const available = useMemo(() => products.map((product) => ({
    ...product,
    stock: batches.filter((batch) => batch.product_id === product.id && !batch.disposed).reduce((sum, batch) => sum + Number(batch.quantity || 0), 0),
  })).filter((product) => hubForProduct(product) === hub && product.stock > 0), [products, batches, hub])
  const count = Object.values(cart).reduce((sum, units) => sum + units, 0)
  const total = available.reduce((sum, product) => sum + product.base_price * (cart[product.id] || 0), 0)
  const availableUnits = available.reduce((sum, product) => sum + product.stock, 0)
  const hubNames = { grocery: 'Grocery Hub', medical: 'Medical Hub', shopping: 'Shopping Hub' }
  const descriptions = { grocery: 'Fresh produce, pantry staples, dairy, and everyday groceries.', medical: 'Pharmacy and health essentials stocked by your store.', shopping: 'Everyday products available from your store.' }
  const medicineRows = products.filter((product) => /^MED-/i.test(product.sku || '')).length

  const importMedicineDataset = async () => {
    if (medicineRows >= 1000) { setError('The 1,000 medicine batches are already loaded.'); return }
    setImportBusy(true); setError('')
    try {
      const fileResponse = await fetch(`${import.meta.env.BASE_URL}data/freshstock-1000-medicines-import.csv`)
      if (!fileResponse.ok) throw new Error('Medicine dataset file could not be loaded.')
      const form = new FormData()
      form.append('file', new File([await fileResponse.blob()], 'freshstock-1000-medicines-import.csv', { type: 'text/csv' }))
      const response = await fetch('/api/import-inventory-csv', { method: 'POST', credentials: 'include', body: form })
      const result = await response.json()
      if (!response.ok) throw new Error(result.detail || 'Medicine dataset import failed.')
      await onImported(result)
    } catch (cause) { setError(cause.message || 'Could not load the medicine database.') }
    finally { setImportBusy(false) }
  }

  const updateCart = (product, delta) => setCart((current) => {
    const next = Math.max(0, Math.min(product.stock, (current[product.id] || 0) + delta))
    const result = { ...current }
    if (next) result[product.id] = next
    else delete result[product.id]
    return result
  })

  const checkout = async () => {
    setBusy(true); setError('')
    try {
      await onPurchase(Object.entries(cart).map(([product_id, units_sold]) => ({ product_id: Number(product_id), units_sold })))
      setCart({})
    } catch (cause) { setError(cause.message || 'Could not complete this order.') }
    finally { setBusy(false) }
  }

  return <section className="space-y-5">
    <header className="overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-[#fff6ee] via-[#fce8f0] to-[#eee2fa] p-6 shadow-card dark:from-[#49333e] dark:via-[#44303f] dark:to-[#3b304c] sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-[9px] font-bold uppercase tracking-[.2em] text-forest dark:text-accent">Storefront · {hubNames[hub]}</p><h2 className="mt-2 text-2xl font-semibold tracking-tight text-main sm:text-3xl">Shop {hub === 'grocery' ? 'fresh' : hub === 'medical' ? 'health' : 'everyday'} essentials</h2><p className="mt-2 max-w-xl text-xs leading-relaxed text-muted">{descriptions[hub]} Every purchase updates store stock and sales history.</p></div><div className="flex flex-wrap items-center gap-2">{hub === 'medical' && <button type="button" onClick={importMedicineDataset} disabled={importBusy || medicineRows >= 1000} className="inline-flex h-10 items-center gap-2 rounded-xl border border-forest/20 bg-white/70 px-3 text-[10px] font-semibold text-forest transition hover:bg-white disabled:opacity-60 dark:bg-white/5 dark:text-accent"><ShoppingBag size={14} />{importBusy ? 'Loading medicines…' : medicineRows >= 1000 ? 'Medicine database loaded' : 'Load 1,000 medicine batches'}</button>}<a href="#overview" className="inline-flex h-10 items-center rounded-xl border border-white/70 bg-white/65 px-3 text-[10px] font-semibold text-muted shadow-sm hover:text-main dark:border-white/10 dark:bg-black/10">Inventory dashboard</a><div className="flex h-10 items-center gap-2 rounded-xl border border-white/70 bg-white/65 px-3 text-xs font-semibold text-forest shadow-sm dark:border-white/10 dark:bg-black/10 dark:text-accent"><ShoppingBag size={15} />{count} in bag</div></div></div>
      {hub === 'medical' && medicineRows < 1000 && <p className="mt-4 rounded-xl border border-amber-500/15 bg-amber-500/5 px-3 py-2.5 text-[10px] leading-relaxed text-muted">This workbook supplies printed expiry dates and forecast priors. It has no storage-temperature history, so imported records start at a provisional 20°C. Verify each medicine’s printed expiry and storage instructions before relying on the estimate.</p>}
    </header>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="grid content-start gap-3 sm:grid-cols-2 2xl:grid-cols-3">
        {available.map((product) => <article key={product.id} className="panel flex min-h-44 flex-col justify-between p-4 transition hover:-translate-y-0.5 hover:shadow-card-hover"><div><div className="flex items-start justify-between gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#f9e2ee] text-forest dark:bg-[#59384d] dark:text-accent"><ShoppingBag size={18} /></span><span className="rounded-full bg-emerald-500/10 px-2 py-1 text-[9px] font-semibold text-emerald-700 dark:text-emerald-300">{product.stock} available</span></div><h3 className="mt-4 text-sm font-semibold text-main">{product.name}</h3><p className="mt-1 text-[10px] text-muted">{product.category} · {product.sku}</p><p className="mt-2 text-sm font-semibold text-forest dark:text-accent">{money(product.base_price, formatCurrency)}</p></div><div className="mt-4 flex justify-end">{cart[product.id] ? <div className="inline-flex items-center gap-3 rounded-xl bg-subtle p-1"><button aria-label={`Remove one ${product.name}`} onClick={() => updateCart(product, -1)} className="icon-button h-8 w-8"><Minus size={13} /></button><span className="min-w-4 text-center text-xs font-semibold tabular-nums">{cart[product.id]}</span><button aria-label={`Add one ${product.name}`} onClick={() => updateCart(product, 1)} disabled={cart[product.id] >= product.stock} className="icon-button h-8 w-8"><Plus size={13} /></button></div> : <button onClick={() => updateCart(product, 1)} className="inline-flex h-9 items-center gap-2 rounded-xl bg-forest px-3 text-[10px] font-semibold text-white hover:bg-forest-dark"><Plus size={13} />Add to bag</button>}</div></article>)}
        {!available.length && <div className="panel p-8 text-center sm:col-span-2 2xl:col-span-3"><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-subtle text-muted"><ShoppingBag size={20} /></span><h3 className="mt-4 text-sm font-semibold text-main">This hub is ready for products</h3><p className="mx-auto mt-2 max-w-md text-[11px] leading-relaxed text-muted">Add stock and set its category to {hub === 'medical' ? 'Pharmacy or Medical' : hub === 'grocery' ? 'Grocery, Produce, Dairy, or Pantry' : 'Shopping or General'} to list it here. {hub === 'medical' ? 'You can load the medicine workbook from the button above.' : 'New stock will appear here when it is received.'}</p></div>}
      </div>
      <aside className="panel h-fit p-5 xl:sticky xl:top-24"><div className="flex items-center justify-between"><div><h3 className="text-sm font-semibold text-main">Your bag</h3><p className="mt-1 text-[10px] text-muted">{count} item{count === 1 ? '' : 's'}</p></div><ShoppingCart size={17} className="text-forest dark:text-accent" /></div>
        {count ? <div className="mt-4 space-y-3">{available.filter((product) => cart[product.id]).map((product) => <div key={product.id} className="flex items-center gap-2 text-[10px]"><span className="min-w-0 flex-1 truncate text-main">{product.name} × {cart[product.id]}</span><span className="font-medium tabular-nums text-main">{money(product.base_price * cart[product.id], formatCurrency)}</span><button aria-label={`Remove ${product.name} from bag`} onClick={() => setCart(({ [product.id]: _, ...rest }) => rest)} className="text-muted hover:text-red-600"><Trash2 size={13} /></button></div>)}<div className="flex justify-between border-t border-line pt-3 text-xs font-semibold"><span>Total</span><span>{money(total, formatCurrency)}</span></div>{error && <p role="alert" className="rounded-lg bg-red-500/5 p-2 text-[10px] text-red-700 dark:text-red-300">{error}</p>}<button onClick={checkout} disabled={busy} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-forest text-xs font-semibold text-white hover:bg-forest-dark disabled:opacity-60">{busy ? 'Placing order…' : <>Place store order <ArrowRight size={14} /></>}</button><p className="text-center text-[9px] leading-relaxed text-muted">Order is recorded by the store. Payment and delivery setup can be connected later.</p></div> : <p className="mt-5 rounded-xl bg-subtle/70 p-4 text-center text-[10px] text-muted">Add an in-stock item to start your order.</p>}
      </aside>
    </div>
    <section className="panel grid gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:p-6"><div><p className="text-[9px] font-bold uppercase tracking-[.16em] text-forest dark:text-accent">Inside {hubNames[hub]}</p><h3 className="mt-1 text-sm font-semibold text-main">Good choices, clear stock information</h3><p className="mt-1 max-w-2xl text-[10px] leading-relaxed text-muted">Browse items currently available at Store #04, check the listed quantity and price, then add what you need to your bag. Completed orders reduce available stock and appear in the store activity log.</p></div><div className="grid grid-cols-2 gap-2 sm:min-w-56"><div className="rounded-xl bg-subtle/75 p-3"><p className="text-[9px] text-muted">Items listed</p><p className="mt-1 text-lg font-semibold tabular-nums text-main">{available.length}</p></div><div className="rounded-xl bg-subtle/75 p-3"><p className="text-[9px] text-muted">Units available</p><p className="mt-1 text-lg font-semibold tabular-nums text-main">{availableUnits.toLocaleString()}</p></div></div></section>
  </section>
}
