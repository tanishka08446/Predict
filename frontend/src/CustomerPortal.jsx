import { useEffect, useMemo, useState } from 'react'
import { ShoppingBag, ShoppingCart, Minus, Plus, LogOut, Search, Sparkles, CheckCircle2, Leaf } from 'lucide-react'
import { ProductImage } from './ProductImage.jsx'
import { hubForProduct } from './Storefront.jsx'
import { useCurrency } from './context/CurrencyContext.jsx'

export default function CustomerPortal({ user, onLogout, onUserChanged }) {
  const { formatCurrency, currency, currencies, setCurrency } = useCurrency()
  const [catalog, setCatalog] = useState({ products: [], batches: [] })
  const [department, setDepartment] = useState('all')
  const [category, setCategory] = useState('all')
  const [deals, setDeals] = useState(false)
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState({})
  const [cartOpen, setCartOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const load = async () => {
    const response = await fetch('/api/catalog', { credentials: 'include' })
    const data = await response.json()
    if (!response.ok) throw new Error(data.detail || 'Could not load the store.')
    setCatalog(data)
  }
  useEffect(() => {
    const refresh = () => load().catch((cause) => setError(cause.message))
    refresh()
    const timer = setInterval(refresh, 15000)
    window.addEventListener('focus', refresh)
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [])
  const selectStore = async (slug) => {
    try {
      const response = await fetch('/api/store/select', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || 'Could not switch store.')
      onUserChanged(data.user)
    } catch (cause) { setError(cause.message) }
  }
  const items = useMemo(() => {
    const grouped = new Map()
    for (const batch of catalog.batches) {
      const item = grouped.get(batch.product_id) || { stock: 0, expiry: batch.predicted_expiry, discount: batch.markdown_percent || 0 }
      item.stock += batch.quantity
      grouped.set(batch.product_id, item)
    }
    return catalog.products.map((p) => ({ ...p, ...grouped.get(p.id) })).filter((p) => p.stock > 0)
  }, [catalog])
  const categories = [...new Set(items.filter((p) => department === 'all' || hubForProduct(p) === department).map((p) => p.category))].sort()
  const shown = items.filter((p) => (department === 'all' || hubForProduct(p) === department) && (category === 'all' || p.category === category) && (!deals || p.discount > 0) && `${p.name} ${p.sku}`.toLowerCase().includes(search.toLowerCase()))
  const changeCart = (p, delta) => setCart((old) => {
    const next = { ...old }; const qty = Math.max(0, Math.min(p.stock, (next[p.id] || 0) + delta))
    if (qty) next[p.id] = qty; else delete next[p.id]
    return next
  })
  const cartItems = items.filter((p) => cart[p.id])
  const total = cartItems.reduce((sum, p) => sum + p.base_price * (1 - p.discount / 100) * cart[p.id], 0)
  const checkout = async () => {
    setBusy(true); setError(''); setMessage('')
    try {
      for (const p of cartItems) {
        const response = await fetch('/api/sales', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ product_id: p.id, units_sold: cart[p.id] }) })
        const data = await response.json()
        if (!response.ok) throw new Error(data.detail || 'Order could not be placed.')
        setCart((old) => { const next = { ...old }; delete next[p.id]; return next })
      }
      setMessage('Order placed successfully. Your stock has been reserved in expiry order.')
      setCartOpen(false)
    } catch (cause) { setError(cause.message) }
    finally { await load().catch((cause) => setError(cause.message)); setBusy(false) }
  }
  return <main className="freshstock-shell min-h-screen text-main">
    <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-panel/95 px-4 py-3 backdrop-blur-xl sm:px-8">
      <div className="flex items-center gap-2.5"><span className="brand-mark grid h-10 w-10 place-items-center overflow-hidden rounded-xl text-white">{user.store?.logo_url ? <img src={user.store.logo_url} alt="" className="h-full w-full object-cover"/> : <Leaf size={20}/>}</span><div><strong className="text-lg">{user.store?.name || 'Freshstock'}</strong><p className="text-[10px] text-muted">Shopper storefront</p></div></div>
      <div className="flex items-center gap-2"><select aria-label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className="control px-2 py-2 text-xs">{currencies.map((c) => <option key={c.code} value={c.code}>{c.symbol} {c.code}</option>)}</select><button onClick={() => setCartOpen(!cartOpen)} className="flex items-center gap-2 rounded-xl bg-forest px-3 py-2.5 text-xs font-semibold text-white"><ShoppingCart size={16}/> Cart ({Object.values(cart).reduce((a,b) => a+b,0)})</button><button onClick={onLogout} aria-label="Sign out" className="icon-button"><LogOut size={16}/></button></div>
    </header>
    <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-8">
      <label className="mb-4 flex items-center gap-2 text-xs font-semibold text-muted">Shopping at
        <select value={user.store?.slug || ''} onChange={(e) => selectStore(e.target.value)} className="control h-9 px-3">{(user.stores || []).map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</select>
      </label>
      <section className="market-hero rounded-3xl p-7 text-white sm:p-12"><p className="text-xs font-semibold uppercase tracking-[.2em] text-white/85">Freshstock Storefront</p><h1 className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight sm:text-5xl">Fresh finds & pharmacy essentials</h1><p className="mt-3 max-w-xl text-sm text-white/90">Welcome, {user.full_name}. Browse available stock and freshness-aware deals from your store.</p></section>
      {message && <p role="status" className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300"><CheckCircle2 size={17}/>{message}</p>}
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {cartOpen && <section className="panel my-5 p-5"><h2 className="text-lg font-semibold">Shopping cart</h2>{cartItems.length ? <>{cartItems.map((p) => <div key={p.id} className="flex items-center justify-between gap-3 border-b border-line py-3 text-sm"><span>{p.name} × {cart[p.id]}</span><button className="text-forest dark:text-accent" onClick={() => changeCart(p, -cart[p.id])}>Remove</button></div>)}<p className="my-4 font-semibold">Estimated total {formatCurrency(total)}</p><button disabled={busy} onClick={checkout} className="rounded-xl bg-forest px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy ? 'Placing order…' : 'Place order'}</button></> : <p className="mt-2 text-sm text-muted">Your cart is empty.</p>}</section>}
      <div className="my-6 flex flex-wrap items-center gap-3"><div className="relative min-w-[180px] flex-1"><Search size={16} className="absolute left-3 top-3 text-muted"/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products or SKU" className="control h-10 w-full pl-9 pr-3 text-sm"/></div>
        <select aria-label="Department" value={department} onChange={(e) => { setDepartment(e.target.value); setCategory('all') }} className="control h-10 px-3 text-xs"><option value="all">All departments</option><option value="grocery">Mall & Grocery</option><option value="medical">Pharmacy & Medicines</option><option value="shopping">Shopping</option></select>
        <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} className="control h-10 px-3 text-xs"><option value="all">All categories</option>{categories.map((c) => <option key={c}>{c}</option>)}</select>
        <button aria-pressed={deals} onClick={() => setDeals(!deals)} className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${deals ? 'border-forest bg-forest text-white' : 'border-line bg-panel'}`}>Fresh Deals / Markdowns</button>
      </div>
      <p className="mb-3 text-xs text-muted">{shown.length} products available</p>
      {!shown.length && <div className="panel p-10 text-center text-sm text-muted"><ShoppingBag className="mx-auto mb-3" size={24}/>No matching stock available right now.</div>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">{shown.map((p) => <article key={p.id} className="panel overflow-hidden"><ProductImage product={p} className="h-36 w-full sm:h-44"/><div className="p-3 sm:p-4"><p className="text-[10px] text-muted">{p.category}</p><h2 className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm font-semibold">{p.name}</h2><p className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-1 text-[9px] font-semibold text-emerald-700 dark:text-emerald-300"><Sparkles size={11}/> AI expiry {p.expiry}</p>{p.discount > 0 && <p className="mt-1 text-xs font-semibold text-rose-600">{p.discount}% deal</p>}<p className="mt-3 font-semibold tabular-nums">{formatCurrency(p.base_price * (1 - p.discount / 100))}</p>
        {cart[p.id] ? <div className="mt-3 flex items-center justify-between rounded-xl border border-line p-1"><button aria-label="Remove one" onClick={() => changeCart(p,-1)} className="p-1"><Minus size={15}/></button><span className="text-xs">{cart[p.id]}</span><button aria-label="Add one" onClick={() => changeCart(p,1)} className="p-1"><Plus size={15}/></button></div> : <button onClick={() => changeCart(p,1)} className="mt-3 flex w-full items-center justify-center gap-1 rounded-xl bg-forest py-2 text-xs font-semibold text-white"><Plus size={14}/> Add to cart</button>}</div></article>)}</div>
    </div>
  </main>
}
