import { dispensingClass, isPharmacy } from './shopperUtils.js'

const rounded = (n) => Math.round((n + Number.EPSILON) * 100) / 100
const publicOrder = (order) => ({ ...order, customer_id: undefined, request_key: undefined,
  items: order.items.map(({ allocations: _allocations, ...item }) => item) })

export function releaseLocalHolds(store, saveStore, record) {
  let changed = false
  for (const order of store.orders || []) {
    if (order.status !== 'HELD' || Date.parse(order.expires_at) > Date.now()) continue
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
  if (path !== '/api/pickup-orders') return null
  if (session.role !== 'customer') return error('Customer access required.', 403)
  store.orders ||= []
  if (method === 'GET') return json({ orders: store.orders.filter((o) => o.customer_id === session.id).slice().reverse().map(publicOrder) })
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
    customer_id: session.id, status: 'HELD', created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 7200000).toISOString(),
    items, total: rounded(total), savings: rounded(savings) }
  store.orders.push(order); saveStore(store)
  return json({ ...publicOrder(order), email_delivery: { sent: false, reason: 'browser_demo' } }, 201)
}
