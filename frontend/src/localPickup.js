import { dispensingClass, isPharmacy } from './shopperUtils.js'

const rounded = (n) => Math.round((n + Number.EPSILON) * 100) / 100
const publicOrder = (order) => ({ ...order, customer_id: undefined, request_key: undefined,
  items: order.items.map(({ allocations: _allocations, ...item }) => item) })

export function releaseLocalHolds(store, saveStore, record) {
  let changed = false
  for (const order of store.orders || []) {
    if (!['HELD', 'RECEIVED', 'PREPARING', 'READY'].includes(order.status) || Date.parse(order.expires_at) > Date.now()) continue
    for (const item of order.items) for (const allocation of item.allocations) {
      const batch = store.batches.find((b) => b.id === allocation.batch_id && b.product_id === item.product_id && !b.disposed)
      const product = store.products.find((p) => p.id === item.product_id)
      if (batch && product) {
        batch.quantity += allocation.quantity
        record(store, 'PICKUP_RELEASED', product, batch, allocation.quantity, 'Pickup hold expired; stock released.')
      }
    }
    order.status = 'EXPIRED'; changed = true
  }
  if (changed) saveStore(store)
}

export async function localPickup({ path, method, request, store, session, saveStore, record, effectiveExpiry, today, json, error }) {
  const base = '/api/pickup-orders'
  if (path !== base && !path.startsWith(`${base}/`)) return null
  const collect = path.match(/^\/api\/pickup-orders\/([^/]+)\/collect$/)
  const update = path.match(/^\/api\/pickup-orders\/([^/]+)$/)
  store.orders ||= []
  if (method === 'GET' && path === base) {
    if (!['customer', 'staff'].includes(session.role)) return error('Account access required.', 403)
    const orders = session.role === 'staff' ? store.orders : store.orders.filter((o) => o.customer_id === session.id)
    return json({ orders: orders.slice().reverse().map((order) => ({ ...publicOrder(order), ...(session.role === 'staff' ? { customer_name: order.customer_name || 'Customer', customer_email: order.customer_email || '' } : {}) })) })
  }
  if (update && method === 'PATCH') {
    let body
    try { body = await request.json() } catch { body = {} }
    const order = store.orders.find((item) => item.code === update[1].toUpperCase())
    if (!order || (session.role === 'customer' && order.customer_id !== session.id)) return error('Pickup order not found.', 404)
    const next = String(body.status || '').toUpperCase()
    if (session.role === 'customer') {
      if (next !== 'CANCELLED' || !['RECEIVED', 'PREPARING'].includes(order.status)) return error('This order can no longer be cancelled. Contact the store if you need help.', 409)
      for (const item of order.items) for (const allocation of item.allocations || []) {
        const batch = store.batches.find((candidate) => candidate.id === allocation.batch_id && candidate.product_id === item.product_id && !candidate.disposed)
        if (batch) batch.quantity += allocation.quantity
      }
      for (const item of order.items) record(store, 'PICKUP_CANCELLED', store.products.find((product) => product.id === item.product_id), null, item.quantity, `Pickup ${order.code} cancelled; stock released.`)
    } else if (session.role === 'staff') {
      const allowed = { RECEIVED: 'PREPARING', PREPARING: 'READY' }
      if (allowed[order.status] !== next) return error('Orders move from Received to Preparing to Ready for pickup.', 409)
    } else return error('Account access required.', 403)
    order.status = next; saveStore(store); return json(publicOrder(order))
  }
  if (collect && method === 'POST') {
    if (session.role !== 'staff') return error('Staff access required.', 403)
    const order = store.orders.find((item) => item.code === collect[1].toUpperCase())
    if (!order) return error('Pickup code not found.', 404)
    if (order.status !== 'READY') return error('Move the order to Ready for pickup before marking it collected.', 409)
    for (const item of order.items) {
      const product = store.products.find((candidate) => candidate.id === item.product_id)
      store.sales.push({ id: store.nextSaleId++, product_id: item.product_id, units_sold: item.quantity, date: today() })
      record(store, 'SALE_RECORDED', product, null, -item.quantity, `Pickup ${order.code} collected.`, item.total)
    }
    order.status = 'COLLECTED'; saveStore(store); return json(publicOrder(order))
  }
  if (path !== base) return error('Pickup order not found.', 404)
  if (session.role !== 'customer') return error('Customer access required.', 403)
  if (method !== 'POST') return error('Method not allowed.', 405)
  let body
  try { body = await request.json() } catch { return error('Invalid order.') }
  if (!/^[0-9a-f-]{36}$/i.test(body.request_key || '') || !Array.isArray(body.items) || !body.items.length || body.items.length > 100) return error('Invalid order.')
  const previous = store.orders.find((o) => o.request_key === body.request_key)
  if (previous) return previous.customer_id === session.id ? json({ ...publicOrder(previous), email_delivery: { sent: false, reason: 'already_reserved' } }) : error('Invalid request key.', 409)
  const seen = new Set(), plans = []
  for (const row of body.items) {
    const product = store.products.find((p) => p.id === Number(row.product_id))
    const quantity = Number(row.quantity)
    if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > 10000 || seen.has(product.id)) return error('Invalid product quantity.')
    if (isPharmacy(product) && dispensingClass(product) !== 'OTC' && !body.pharmacy_ack) return error('Confirm pharmacist review.', 422)
    seen.add(product.id)
    const batches = store.batches.filter((b) => b.product_id === product.id && !b.disposed && b.quantity > 0 &&
      b.printed_expiry >= today() && effectiveExpiry(b, product) >= today()).sort((a, b) =>
      effectiveExpiry(a, product).localeCompare(effectiveExpiry(b, product)) || a.printed_expiry.localeCompare(b.printed_expiry) || a.id - b.id)
    if (batches.reduce((n, b) => n + b.quantity, 0) < quantity) return error(`Not enough fresh stock for ${product.name}.`, 409)
    plans.push({ product, quantity, batches })
  }
  const items = []; let total = 0, savings = 0
  for (const { product, quantity, batches } of plans) {
    let left = quantity, line = 0; const allocations = []
    for (const batch of batches) {
      const take = Math.min(left, batch.quantity)
      line += take * product.base_price * (1 - (isPharmacy(product) ? 0 : batch.markdown_percent || 0) / 100)
      allocations.push({ batch_id: batch.id, quantity: take }); batch.quantity -= take; left -= take
      if (!left) break
    }
    const saved = quantity * product.base_price - line
    total += line; savings += saved
    items.push({ product_id: product.id, name: product.name, quantity, total: rounded(line), savings: rounded(saved), allocations })
    record(store, 'PICKUP_HELD', product, null, -quantity, 'Stock reserved for pickup.')
  }
  const order = { code: crypto.randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase(), request_key: body.request_key,
    customer_id: session.id, customer_name: session.full_name, customer_email: session.email, status: 'RECEIVED', created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 7200000).toISOString(),
    items, total: rounded(total), savings: rounded(savings) }
  store.orders.push(order); saveStore(store)
  return json({ ...publicOrder(order), email_delivery: { sent: false, reason: 'browser_demo' } }, 201)
}
