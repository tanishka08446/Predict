import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, ClipboardList, Clock3, LogOut, Minus, Plus, Search, ShoppingBag, ShoppingCart, Leaf, X } from 'lucide-react'
import ShopperImage from './ShopperImage.jsx'
import { dispensingClass, freshLabel, isPharmacy, quoteProduct, shopperProducts } from './shopperUtils.js'
import { hubForProduct } from './Storefront.jsx'
import { useCurrency } from './context/CurrencyContext.jsx'

const PAGE_SIZE = 30
const dateTime = (value) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))

async function api(path, options = {}) {
  const response = await fetch(path, { credentials: 'include', ...options })
  const data = await response.json()
  if (!response.ok) throw new Error(data.detail || 'The store could not complete this request.')
  return data
}
const post = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

function Drawer({ title, onClose, children }) {
  const ref = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const previous = document.activeElement
    const panel = ref.current
    panel?.focus()
    const key = (event) => {
      if (event.key === 'Escape') closeRef.current()
      if (event.key !== 'Tab' || !panel) return
      const nodes = [...panel.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), [tabindex="0"]')]
      if (!nodes.length) { event.preventDefault(); return }
      if (event.shiftKey && (document.activeElement === nodes[0] || document.activeElement === panel)) { event.preventDefault(); nodes.at(-1).focus() }
      else if (!event.shiftKey && document.activeElement === nodes.at(-1)) { event.preventDefault(); nodes[0].focus() }
    }
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('keydown', key); previous?.focus() }
  }, [])
  return <div className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
    <section ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className="ml-auto flex h-full w-full max-w-md flex-col border-l border-line bg-panel shadow-2xl outline-none">
      <header className="flex items-center justify-between border-b border-line px-5 py-4"><h2 className="text-lg font-semibold text-main">{title}</h2><button onClick={onClose} aria-label="Close drawer" className="icon-button"><X size={17}/></button></header>
      <div className="flex-1 overflow-y-auto p-5">{children}</div>
    </section>
  </div>
}

function Stepper({ product, quantity, change, disabled = false }) {
  return <div className="flex h-10 items-center justify-between rounded-xl border border-line bg-subtle/60 px-1">
    <button type="button" disabled={disabled} aria-label={'Remove one ' + product.name} onClick={() => change(product, -1)} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-panel disabled:opacity-40"><Minus size={15}/></button>
    <span className="text-sm font-semibold tabular-nums">{quantity}</span>
    <button type="button" disabled={disabled || quantity >= product.stock} aria-label={'Add one ' + product.name} onClick={() => change(product, 1)} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-panel disabled:opacity-40"><Plus size={15}/></button>
  </div>
}

function ProductCard({ product: p, quantity, change, money }) {
  const medical = isPharmacy(p)
  return <article className="panel flex h-full flex-col overflow-hidden">
    <ShopperImage product={p}/>
    <div className="flex flex-1 flex-col p-3 sm:p-4">
      <p className="text-[11px] text-muted">{p.category}</p>
      <h2 className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm font-semibold text-main">{p.name}</h2>
      {(p.pack_size || p.key_details) && <p className="mt-1 line-clamp-2 min-h-[2rem] text-[10px] leading-relaxed text-muted">{[p.pack_size, p.key_details].filter(Boolean).join(' · ')}</p>}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {medical && <span className="rounded-full bg-sky-500/10 px-2 py-1 text-[10px] font-semibold text-sky-700 dark:text-sky-300">{dispensingClass(p) === 'Review' ? 'Pharmacist review' : dispensingClass(p)}</span>}
        <span className="rounded-full bg-emerald-500/10 px-2 py-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">{freshLabel(p.expiry)}</span>
      </div>
      <div className="mt-auto pt-4">
        <div className="mb-3 flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1">
          <strong className="text-lg tabular-nums text-main">{money(p.base_price * (1 - p.discount / 100))}</strong>
          {p.discount > 0 && <><del className="text-xs text-muted">{money(p.base_price)}</del><span className="rounded-full bg-rose-500/10 px-2 py-1 text-[10px] font-bold text-rose-700 dark:text-rose-300">{p.discount}% OFF</span></>}
        </div>
        {quantity ? <Stepper product={p} quantity={quantity} change={change}/> : <button type="button" onClick={() => change(p, 1)} className="flex h-10 w-full items-center justify-center gap-1 rounded-xl bg-forest text-xs font-semibold text-white hover:bg-forest-dark"><Plus size={15}/> Add to cart</button>}
      </div>
    </div>
  </article>
}

export default function CustomerPortal({ user, onLogout, onUserChanged }) {
  const { formatCurrency: money, currency, currencies, setCurrency } = useCurrency()
  const [catalog, setCatalog] = useState({ products: [], batches: [] })
  const [department, setDepartment] = useState('all')
  const [category, setCategory] = useState('all')
  const [deals, setDeals] = useState(false)
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [cart, setCart] = useState({})
  const [drawer, setDrawer] = useState('')
  const [orders, setOrders] = useState([])
  const [confirmation, setConfirmation] = useState(null)
  const [busy, setBusy] = useState(false)
  const [ack, setAck] = useState(false)
  const [error, setError] = useState('')
  const [ordersLoading, setOrdersLoading] = useState(false)
  const requestKey = useRef('')
  const load = async () => setCatalog(await api('/api/catalog'))
  useEffect(() => {
    let active = true
    const refresh = async () => {
      try { const data = await api('/api/catalog'); if (active) setCatalog(data) }
      catch (cause) { if (active) setError(cause.message) }
    }
    refresh()
    const timer = setInterval(refresh, 15000)
    window.addEventListener('focus', refresh)
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [user.store?.slug])
  useEffect(() => {
    if (drawer !== 'orders') return undefined
    let active = true
    const refreshOrders = async () => { try { const data = await api('/api/pickup-orders'); if (active) setOrders(data.orders || []) } catch { /* Keep the last visible order state while briefly offline. */ } }
    const timer = setInterval(refreshOrders, 12000)
    return () => { active = false; clearInterval(timer) }
  }, [drawer])
  useEffect(() => { setLimit(PAGE_SIZE) }, [department, category, deals, search])
  const items = useMemo(() => shopperProducts(catalog.products, catalog.batches), [catalog])
  const departmentOf = (p) => isPharmacy(p) ? 'medical' : hubForProduct(p)
  const categories = [...new Set(items.filter((p) => department === 'all' || departmentOf(p) === department).map((p) => p.category))].sort()
  const shown = items.filter((p) => (department === 'all' || departmentOf(p) === department) &&
    (category === 'all' || p.category === category) && (!deals || p.discount > 0) &&
    (p.name + ' ' + p.sku).toLowerCase().includes(search.toLowerCase()))
  const cartItems = items.filter((p) => cart[p.id])
  const missingIds = Object.keys(cart).filter((id) => !items.some((p) => p.id === Number(id)))
  const count = Object.values(cart).reduce((a, b) => a + b, 0)
  const quotes = cartItems.map((p) => quoteProduct(p, cart[p.id]))
  const total = quotes.reduce((sum, q) => sum + q.total, 0)
  const savings = quotes.reduce((sum, q) => sum + q.savings, 0)
  const needsReview = cartItems.some((p) => isPharmacy(p) && dispensingClass(p) !== 'OTC')
  const unavailable = count !== cartItems.reduce((sum, p) => sum + cart[p.id], 0) || quotes.some((q) => !q.available)
  const change = (p, delta) => {
    requestKey.current = ''; setAck(false)
    setCart((old) => {
      const next = { ...old }, qty = Math.max(0, Math.min(p.stock, (old[p.id] || 0) + delta))
      if (qty) next[p.id] = qty; else delete next[p.id]
      return next
    })
  }
  const removeMissing = (id) => {
    requestKey.current = ''; setAck(false)
    setCart((old) => { const next = { ...old }; delete next[id]; return next })
  }
  const openOrders = async () => {
    setError(''); setDrawer('orders'); setOrdersLoading(true)
    try { setOrders((await api('/api/pickup-orders')).orders) }
    catch (cause) { setError(cause.message) }
    finally { setOrdersLoading(false) }
  }
  const cancelOrder = async (order) => {
    setBusy(true); setError('')
    try {
      await api(`/api/pickup-orders/${order.code}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'CANCELLED' }) })
      setOrders((items) => items.map((item) => item.code === order.code ? { ...item, status: 'CANCELLED' } : item))
      await load().catch(() => {})
    } catch (cause) { setError(cause.message) } finally { setBusy(false) }
  }
  const selectStore = async (slug) => {
    try {
      const data = await api('/api/store/select', post({ slug }))
      setCart({}); requestKey.current = ''; setAck(false); setCatalog({ products: [], batches: [] })
      setError(''); setDrawer(''); onUserChanged(data.user)
    } catch (cause) { setError(cause.message) }
  }
  const checkout = async () => {
    if (busy || !cartItems.length || unavailable || (needsReview && !ack)) return
    setBusy(true); setError('')
    requestKey.current ||= crypto.randomUUID()
    try {
      const order = await api('/api/pickup-orders', post({ request_key: requestKey.current,
        items: cartItems.map((p) => ({ product_id: p.id, quantity: cart[p.id] })), pharmacy_ack: ack }))
      setConfirmation(order); setCart({}); requestKey.current = ''; setAck(false); setDrawer('confirmation')
      await load().catch(() => {})
    } catch (cause) { setError(cause.message); await load().catch(() => {}) }
    finally { setBusy(false) }
  }
  const close = () => { if (!busy) { setDrawer(''); setError('') } }
  return <main className="freshstock-shell min-h-screen text-main">
    <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-panel/95 px-4 py-3 backdrop-blur-xl sm:px-8">
      <div className="flex items-center gap-2.5"><span className="brand-mark grid h-10 w-10 place-items-center overflow-hidden rounded-xl text-white">{user.store?.logo_url ? <img src={user.store.logo_url} alt="" className="h-full w-full object-cover"/> : <Leaf size={20}/>}</span><div><strong className="text-lg">{user.store?.name || 'Freshstock'}</strong><p className="text-[10px] text-muted">Shopper storefront</p></div></div>
      <div className="flex flex-wrap items-center gap-2"><select aria-label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className="control px-2 py-2 text-xs">{currencies.map((c) => <option key={c.code} value={c.code}>{c.symbol} {c.code}</option>)}</select>
        <button onClick={openOrders} className="flex items-center gap-1.5 rounded-xl border border-line px-3 py-2.5 text-xs font-semibold"><ClipboardList size={15}/> Orders</button>
        <button onClick={() => { setError(''); setDrawer('cart') }} className="flex items-center gap-2 rounded-xl bg-forest px-3 py-2.5 text-xs font-semibold text-white"><ShoppingCart size={16}/> Cart ({count})</button>
        <button onClick={onLogout} aria-label="Sign out" className="icon-button"><LogOut size={16}/></button></div>
    </header>
    <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-8">
      <label className="mb-4 flex items-center gap-2 text-xs font-semibold text-muted">Shopping at <select value={user.store?.slug || ''} onChange={(e) => selectStore(e.target.value)} className="control h-9 px-3">{(user.stores || []).map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</select></label>
      <section className="market-hero rounded-3xl p-7 text-white sm:p-12"><p className="text-xs font-semibold uppercase tracking-[.2em] text-white/85">Freshstock Storefront</p><h1 className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight sm:text-5xl">Fresh finds & pharmacy essentials</h1><p className="mt-3 max-w-xl text-sm text-white/90">Welcome, {user.full_name}. Browse available stock and reserve it for in-store pickup.</p></section>
      {catalog.store && [catalog.store.address, catalog.store.opening_hours, catalog.store.pickup_instructions, catalog.store.contact_phone].some(Boolean) && <section aria-label="Store and pickup information" className="mt-4 grid gap-3 rounded-2xl border border-line bg-panel p-4 sm:grid-cols-2 lg:grid-cols-4">{catalog.store.address && <div><p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Store address</p><p className="mt-1 text-xs">{catalog.store.address}</p></div>}{catalog.store.opening_hours && <div><p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Opening hours</p><p className="mt-1 text-xs">{catalog.store.opening_hours}</p></div>}{catalog.store.pickup_instructions && <div><p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Pickup</p><p className="mt-1 text-xs">{catalog.store.pickup_instructions}</p></div>}{catalog.store.contact_phone && <div><p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Contact</p><a className="mt-1 inline-block text-xs font-semibold text-forest underline" href={`https://wa.me/${String(catalog.store.contact_phone).replace(/\D/g, '')}`} target="_blank" rel="noreferrer">WhatsApp store</a></div>}</section>}
      {error && !drawer && <p role="alert" className="mt-4 rounded-xl bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
      <div className="my-6 flex flex-wrap items-center gap-3"><div className="relative min-w-[180px] flex-1"><Search size={16} className="absolute left-3 top-3 text-muted"/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products or SKU" className="control h-10 w-full pl-9 pr-3 text-sm"/></div>
        <select aria-label="Department" value={department} onChange={(e) => { setDepartment(e.target.value); setCategory('all') }} className="control h-10 px-3 text-xs"><option value="all">All departments</option><option value="grocery">Mall & Grocery</option><option value="medical">Pharmacy & Medicines</option><option value="shopping">Shopping</option></select>
        <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} className="control h-10 px-3 text-xs"><option value="all">All categories</option>{categories.map((c) => <option key={c}>{c}</option>)}</select>
        <button aria-pressed={deals} onClick={() => setDeals(!deals)} className={'rounded-xl border px-4 py-2.5 text-xs font-semibold ' + (deals ? 'border-forest bg-forest text-white' : 'border-line bg-panel')}>Fresh Deals / Markdowns</button>
      </div>
      <p className="mb-3 text-xs text-muted">{shown.length} products available · showing {Math.min(limit, shown.length)}</p>
      {!shown.length && <div className="panel p-10 text-center text-sm text-muted"><ShoppingBag className="mx-auto mb-3" size={24}/>No matching stock available right now.</div>}
      <div className="grid grid-cols-2 items-stretch gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">{shown.slice(0, limit).map((p) => <ProductCard key={p.id} product={p} quantity={cart[p.id] || 0} change={change} money={money}/>)}</div>
      {limit < shown.length && <div className="mt-6 text-center"><button onClick={() => setLimit((n) => n + PAGE_SIZE)} className="rounded-xl border border-line bg-panel px-6 py-3 text-sm font-semibold hover:bg-subtle">Load More</button></div>}
    </div>
    {drawer === 'cart' && <Drawer title="Shopping cart" onClose={close}>
      {error && <p role="alert" className="mb-3 rounded-lg bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {!count ? <p className="text-sm text-muted">Your cart is empty.</p> : <>
        <div className="space-y-3">{cartItems.map((p) => <div key={p.id} className="flex items-center justify-between gap-3 border-b border-line pb-3"><div className="min-w-0"><p className="text-sm font-semibold">{p.name}</p><p className="text-xs text-muted">{money(quoteProduct(p, cart[p.id]).total)}</p></div><div className="w-28 shrink-0"><Stepper product={p} quantity={cart[p.id]} change={change} disabled={busy}/></div></div>)}</div>
        {missingIds.map((id) => <div key={id} className="mt-2 flex justify-between gap-2 rounded-lg bg-amber-500/10 p-3 text-xs"><span>An item is no longer available.</span><button disabled={busy} onClick={() => removeMissing(id)} className="font-semibold underline">Remove</button></div>)}
        {unavailable && <p className="mt-3 text-sm text-red-700 dark:text-red-300">Some stock changed. Refresh or remove unavailable items before reserving.</p>}
        <div className="mt-5 flex justify-between text-sm font-semibold"><span>Estimated total</span><span>{money(total)}</span></div>
        <p className="mt-4 rounded-xl bg-emerald-500/10 p-3 text-sm font-semibold text-emerald-700 dark:text-emerald-300">You're saving {money(savings)} on this order</p>
        <p className="mt-3 text-xs text-muted">Stock is held for 2 hours for in-store pickup. No payment is taken online. Final pricing is confirmed by the store.</p>
        {needsReview && <label className="mt-4 flex items-start gap-2 text-xs text-muted"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)}/> I understand prescription or unclassified medicines require pharmacist review at pickup.</label>}
        <button disabled={busy || unavailable || (needsReview && !ack) || !cartItems.length} onClick={checkout} className="mt-4 w-full rounded-xl bg-forest px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Reserving…' : 'Reserve for 2-hour pickup'}</button>
      </>}
    </Drawer>}
    {drawer === 'confirmation' && confirmation && <Drawer title="Pickup confirmed" onClose={close}>
      <CheckCircle2 size={30} className="text-emerald-600"/><h3 className="mt-3 text-lg font-semibold">Your 2-hour hold is ready</h3>
      <p className="mt-2 text-sm text-muted">Show this code at the store before {dateTime(confirmation.expires_at)}.</p>
      <p className="my-4 rounded-xl bg-subtle p-4 text-center text-2xl font-bold tracking-widest">{confirmation.code}</p>
      <p className="text-sm">Total {money(confirmation.total)} · Saved {money(confirmation.savings)}</p>
      <p className="mt-4 rounded-xl bg-emerald-500/10 p-3 text-xs leading-relaxed text-emerald-800 dark:text-emerald-300">{confirmation.email_delivery?.sent ? 'A pickup confirmation is on its way to your inbox 😊' : confirmation.email_delivery?.reason === 'browser_demo' ? 'Browser demo: this reservation is saved here, but email needs the connected Django backend 📩' : confirmation.email_delivery?.reason === 'gmail_not_configured' ? 'Your pickup is reserved. The store still needs to configure Gmail to email your confirmation 📩' : confirmation.email_delivery?.reason === 'smtp_error' ? 'Your pickup is reserved, but the confirmation email could not be sent. Please keep this pickup code 💚' : 'Your pickup is reserved. Keep this code handy for the store team 💚'}</p>
      <button onClick={openOrders} className="mt-4 rounded-xl bg-forest px-4 py-2 text-sm font-semibold text-white">View my orders</button>
    </Drawer>}
    {drawer === 'orders' && <Drawer title="My Orders / Pickup History" onClose={close}>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      {ordersLoading ? <p className="text-sm text-muted">Loading orders…</p> : !orders.length ? <p className="text-sm text-muted">No pickup orders yet.</p> :
        <div className="space-y-3"><p className="rounded-xl bg-emerald-500/10 p-3 text-sm font-semibold text-emerald-700 dark:text-emerald-300">Total savings {money(orders.reduce((sum, order) => sum + Number(order.savings || 0), 0))}</p>{orders.map((order) => <article key={order.code} className="rounded-xl border border-line p-4">
          <div className="flex justify-between gap-2"><strong className="text-sm">Pickup {order.code}</strong><span className="text-xs font-semibold text-forest dark:text-accent">{{ RECEIVED: 'Received', PREPARING: 'Preparing', READY: 'Ready for pickup', COLLECTED: 'Collected', CANCELLED: 'Cancelled', EXPIRED: 'Expired' }[order.status] || order.status}</span></div>
          {['RECEIVED', 'PREPARING', 'READY', 'COLLECTED'].includes(order.status) && <div className="mt-3 flex gap-1" aria-label={`Order status: ${order.status}`}>{['RECEIVED', 'PREPARING', 'READY', 'COLLECTED'].map((step, index) => <span key={step} className={`h-1.5 flex-1 rounded-full ${index <= ['RECEIVED', 'PREPARING', 'READY', 'COLLECTED'].indexOf(order.status) ? 'bg-emerald-500' : 'bg-subtle'}`}/>)}</div>}
          <p className="mt-2 text-xs text-muted"><Clock3 size={12} className="mr-1 inline"/>Hold until {dateTime(order.expires_at)}</p>
          <p className="mt-2 text-xs text-muted">{order.items.map((item) => item.name + ' × ' + item.quantity).join(', ')}</p>
          <p className="mt-2 text-sm font-semibold">Total {money(order.total)} · Saved {money(order.savings)}</p>
          {['RECEIVED', 'PREPARING'].includes(order.status) && <button disabled={busy} onClick={() => cancelOrder(order)} className="mt-3 rounded-lg border border-red-500/20 px-3 py-2 text-xs font-semibold text-red-700 disabled:opacity-50">{busy ? 'Cancelling…' : 'Cancel reservation'}</button>}
        </article>)}</div>}
    </Drawer>}
  </main>
}
