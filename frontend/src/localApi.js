import { resolveImage } from './imageCatalog.js'
import { localPickup, releaseLocalHolds } from './localPickup.js'

const STORE_KEY = 'freshstock-browser-store-v1'
const USER_KEY = 'freshstock-browser-user-v1'
const ACCOUNTS_KEY = 'freshstock-browser-accounts-v1'
const STORES_KEY = 'freshstock-browser-stores-v1'
const defaultStore = { id: 'default', slug: 'default', name: 'Main Store', store_type: 'general', currency: 'INR', logo_url: '', address: '', opening_hours: '', pickup_instructions: '', contact_phone: '' }
const passwordDigest = async (password) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password)))).map((byte) => byte.toString(16).padStart(2, '0')).join('')
const DAY_MS = 86_400_000
const localToday = () => {
  const now = new Date()
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())).toISOString().slice(0, 10)
}
const plusDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
const dateDistance = (later, earlier) => Math.round((Date.parse(`${later}T00:00:00Z`) - Date.parse(`${earlier}T00:00:00Z`)) / DAY_MS)
const safeJson = (value, fallback) => { try { return JSON.parse(value) ?? fallback } catch { return fallback } }
const emptyStore = () => ({ products: [], batches: [], sales: [], history: [], nextProductId: 1, nextBatchId: 1, nextSaleId: 1, nextHistoryId: 1 })
const inventoryKey = () => {
  const session = safeJson(localStorage.getItem(USER_KEY), {})
  const slug = session.store?.slug || 'default'
  return slug === 'default' ? STORE_KEY : `${STORE_KEY}:${slug}`
}
const readStores = () => safeJson(localStorage.getItem(STORES_KEY), [{ ...defaultStore }])
const publicStore = ({ invite_code: _code, ...store }) => store
const readStore = () => {
  const store = safeJson(localStorage.getItem(inventoryKey()), emptyStore())
  return store
}
const saveStore = (store) => { localStorage.setItem(inventoryKey(), JSON.stringify(store)); window.dispatchEvent(new CustomEvent('freshstock-store-change')) }
const record = (store, action_type, product, batch, quantity_delta, details, financial_impact = 0) => {
  store.history.unshift({ id: store.nextHistoryId++, timestamp: new Date().toISOString(), staff_name: 'Demo visitor', action_type, product_name: product?.name || 'Inventory', sku: product?.sku || '', batch_id: batch?.id || null, quantity_delta, details, financial_impact })
}

function effectiveExpiry(batch, product) {
  const printed = batch.printed_expiry
  const baseDays = Math.max(0, dateDistance(batch.printed_expiry, batch.received_date))
  const rate = Math.min(8, Math.max(1, 2 ** ((Number(batch.current_temp) - Number(product.optimal_temp)) / 10)))
  const thermalDate = plusDays(batch.received_date, Math.max(0, Math.ceil(baseDays / rate)))
  return thermalDate < printed ? thermalDate : printed
}

function riskFor(product, batch, priorStock, history) {
  const expiry = batch.predicted_expiry || effectiveExpiry(batch, product)
  const today = localToday()
  const distance = dateDistance(expiry, today)
  const days = Math.max(0, distance)
  const recent = history.slice(-14)
  const velocity = recent.length ? recent.reduce((sum, sale) => sum + Number(sale.units_sold || 0), 0) / recent.length : 0
  const has_demand_data = history.length > 0 || Number(product.baseline_daily_demand) > 0
  let ahead = priorStock
  const forecasts = Array.from({ length: distance >= 0 ? distance + 1 : 0 }, (_, index) => {
    const date = plusDays(today, index)
    const weekdaySales = history.filter((sale) => new Date(`${sale.date}T00:00:00Z`).getUTCDay() === new Date(`${date}T00:00:00Z`).getUTCDay()).slice(-5)
    const dayVelocity = weekdaySales.length ? weekdaySales.reduce((sum, sale) => sum + Number(sale.units_sold || 0), 0) / weekdaySales.length : velocity
    const prior = Number(product.baseline_daily_demand) || 0
    const demand = Math.max(0, Number((history.length ? dayVelocity : prior).toFixed(2)))
    const used = Math.min(ahead, demand)
    ahead -= used
    return { date, predicted_units: Number((demand - used).toFixed(2)) }
  })
  const predicted_sales = forecasts.reduce((sum, forecast) => sum + forecast.predicted_units, 0)
  const expected_sold = Math.min(Number(batch.quantity), Math.floor(predicted_sales))
  const estimated_waste_units = has_demand_data || distance < 0 ? Math.max(0, Number(batch.quantity) - expected_sold) : 0
  const waste_share = batch.quantity ? estimated_waste_units / batch.quantity : 0
  const is_at_risk = distance >= 0 && has_demand_data && Number(batch.quantity) > predicted_sales
  const recommended_discount_percent = !is_at_risk ? 0 : waste_share <= 0.15 ? 20 : waste_share <= 0.35 ? 35 : 50
  const estimated_sell_through = batch.quantity ? Math.max(0, Math.min(100, Math.round((Number(batch.quantity) - estimated_waste_units) / Number(batch.quantity) * 100))) : 100
  const thermal_variance = Number((Number(batch.current_temp) - Number(product.optimal_temp)).toFixed(1))
  const thermal_days = Math.max(0, dateDistance(batch.printed_expiry, expiry))
  const model_confidence = history.length >= 7 ? 78 : history.length ? 48 : Number(product.baseline_daily_demand) > 0 ? 35 : 25
  const spoilage_risk_factor = waste_share * 2 + Math.max(0, thermal_variance) * .035 + (1 - model_confidence / 100) * .3
  const spoilage_probability = Number(Math.min(99, Math.max(1, 100 * (1 - Math.exp(-spoilage_risk_factor)))).toFixed(1))
  const explanation = distance < 0 ? 'This batch has passed its effective expiry. Review it for disposal.' : !has_demand_data ? 'No sales history or demand baseline is available. Record sales to assess sell-through.' : `AI pulled expiry forward by ${thermal_days} day(s) due to ${thermal_variance >= 0 ? '+' : ''}${thermal_variance}°C thermal variance; predicted ${estimated_sell_through}% sell-through leaves ~${estimated_waste_units} units at risk.`
  return { product_id: product.id, days_remaining: days, predicted_sales: Number(predicted_sales.toFixed(2)), estimated_waste_units, recommended_discount_percent, is_at_risk, has_demand_data, daily_forecast: forecasts, spoilage_probability, model_confidence, explanation }
}

function dashboard(store) {
  const products = new Map(store.products.map((product) => [product.id, product]))
  const histories = new Map()
  for (const sale of store.sales) {
    if (!histories.has(sale.product_id)) histories.set(sale.product_id, [])
    histories.get(sale.product_id).push(sale)
  }
  for (const history of histories.values()) history.sort((a, b) => a.date.localeCompare(b.date))
  const ordered = store.batches.filter((batch) => products.has(batch.product_id))
    .map((batch) => ({ ...batch, predicted_expiry: effectiveExpiry(batch, products.get(batch.product_id)) }))
    .sort((a, b) => a.predicted_expiry.localeCompare(b.predicted_expiry) || a.printed_expiry.localeCompare(b.printed_expiry) || a.id - b.id)
  const ahead = new Map()
  const batches = ordered.map((batch) => {
    const product = products.get(batch.product_id)
    const predicted_expiry = batch.predicted_expiry
    const waste_risk = riskFor(product, batch, ahead.get(product.id) || 0, histories.get(product.id) || [])
    if (!batch.disposed && predicted_expiry >= localToday() && batch.printed_expiry >= localToday()) {
      ahead.set(product.id, (ahead.get(product.id) || 0) + Math.max(0, Number(batch.quantity)))
    }
    const status = batch.disposed ? 'DISPOSED' : Number(batch.quantity) <= 0 ? 'OUT_OF_STOCK' : predicted_expiry < localToday() ? 'EXPIRED' : !waste_risk.has_demand_data ? 'UNASSESSED' : waste_risk.is_at_risk && (waste_risk.days_remaining <= 2 || waste_risk.estimated_waste_units / batch.quantity >= .5) ? 'CRITICAL' : waste_risk.is_at_risk ? 'AT_RISK' : 'HEALTHY'
    return { ...batch, product_name: product.name, sku: product.sku, category: product.category, image_url: product.image_url || '', base_price: product.base_price, optimal_temp: product.optimal_temp, predicted_expiry, status, waste_risk }
  }).filter(Boolean).sort((a, b) => a.predicted_expiry.localeCompare(b.predicted_expiry) || a.printed_expiry.localeCompare(b.printed_expiry) || a.id - b.id)
  const activeBatches = batches.filter((batch) => !batch.disposed && batch.quantity > 0)
  const atRisk = activeBatches.filter((batch) => ['AT_RISK', 'CRITICAL'].includes(batch.status))
  return {
    products: store.products,
    batches,
    ai_telemetry: { status: 'online', models: ['Demand Forecaster: Browser seasonal regression', 'Thermal Spoilage Model: Q10 decay', 'Vision Label Extractor: OCR/heuristic fallback'], forecast_model: 'Seasonal moving-average fallback', thermal_model: 'Arrhenius-inspired Q10 degradation', vision_model: 'Local OCR and heuristic parser' },
    kpis: {
      batch_count: activeBatches.length,
      product_count: store.products.length,
      total_inventory_value: activeBatches.reduce((sum, batch) => sum + batch.quantity * batch.base_price, 0),
      at_risk_stock_value: atRisk.reduce((sum, batch) => sum + batch.quantity * batch.base_price, 0),
      predicted_waste_reduction_savings: activeBatches.filter((batch) => batch.markdown_percent).reduce((sum, batch) => sum + batch.waste_risk.estimated_waste_units * batch.base_price * batch.markdown_percent / 100, 0),
    },
  }
}

function summarizeHistory(items) {
  return {
    total_sales_logged: items.filter((item) => item.action_type === 'SALE_RECORDED').reduce((sum, item) => sum + Math.abs(item.quantity_delta), 0),
    units_marked_down: items.filter((item) => item.action_type === 'MARKDOWN_APPLIED').reduce((sum, item) => sum + Math.abs(item.quantity_delta), 0),
    waste_prevented: items.filter((item) => item.action_type === 'MARKDOWN_APPLIED').reduce((sum, item) => sum + Number(item.financial_impact || 0), 0),
    disposed_expired_units: items.filter((item) => item.action_type === 'BATCH_EXPIRED_DISPOSED').reduce((sum, item) => sum + Math.abs(item.quantity_delta), 0),
  }
}

const jsonResponse = (data, status = 200) => new Response(status === 204 ? null : JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
const errorResponse = (detail, status = 400) => jsonResponse({ detail }, status)
const parseBody = async (request) => { try { return await request.json() } catch { return {} } }

async function routeLocalApi(input, init = {}) {
  const request = input instanceof Request ? input : new Request(new URL(input, location.origin), init)
  const url = new URL(request.url)
  const path = url.pathname.replace(/^\/Predict\//, '/').replace(/\/$/, '') || '/'
  const method = request.method.toUpperCase()
  const store = readStore()

  if (path === '/api/health') return jsonResponse({ status: 'ok', mode: 'browser-local' })
  const session = safeJson(localStorage.getItem(USER_KEY), null)
  const stores = readStores()
  if (path === '/api/stores' && method === 'GET') return jsonResponse(stores.map(publicStore))
  if (path === '/api/auth/me') return session ? jsonResponse({ user: { ...session, role: session.role || 'staff', store: session.store || defaultStore, stores: session.stores || [defaultStore] } }) : errorResponse('Sign in to continue.', 401)
  if (path === '/api/auth/guest' && method === 'POST') {
    const user = { id: 'guest', full_name: 'Guest Shopper', email: 'guest@freshstock.local', role: 'customer', store: defaultStore, stores: stores.map(publicStore) }
    localStorage.setItem(USER_KEY, JSON.stringify(user)); return jsonResponse({ user })
  }
  if (path === '/api/auth/login' || path === '/api/auth/register') {
    const body = await parseBody(request)
    const role = body.role || 'customer'
    if (!['staff', 'customer'].includes(role)) return errorResponse('Invalid role.')
    const accounts = safeJson(localStorage.getItem(ACCOUNTS_KEY), [])
    const email = String(body.email || '').trim().toLowerCase()
    if (!email || !body.password) return errorResponse('Email and password are required.')
    const hash = await passwordDigest(body.password)
    let account = accounts.find((item) => item.email === email && item.role === role)
    if (path.endsWith('register')) {
      if (!body.full_name || body.password.length < 10) return errorResponse('Name and a password of at least 10 characters are required.')
      if (account) return errorResponse('This email already has an account in this portal. Choose Sign in.', 409)
      let selected = stores.find((item) => item.slug === (body.store_slug || 'default'))
      if (role === 'staff') {
        if (body.store_slug) {
          if (!selected?.invite_code || selected.invite_code !== body.invite_code) return errorResponse('Invalid store invitation.', 403)
        } else {
          if (!String(body.store_name || '').trim()) return errorResponse('Enter your store name.')
          const slug = String(body.store_name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'store'
          selected = { id: crypto.randomUUID(), slug: slug + '-' + crypto.randomUUID().slice(0, 8), name: body.store_name.trim(), store_type: body.store_type || 'general', currency: body.currency || 'INR', logo_url: body.logo_url || '' }
          stores.push(selected); localStorage.setItem(STORES_KEY, JSON.stringify(stores))
        }
      }
      if (!selected) return errorResponse('Store not found.', 404)
      account = { id: crypto.randomUUID(), full_name: body.full_name, email, role, hash, store_slug: selected.slug, store_slugs: [selected.slug] }
      accounts.push(account); localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts))
    } else if (!account || account.hash !== hash) {
      const other = accounts.find((item) => item.email === email && item.role !== role && item.hash === hash)
      if (other) return jsonResponse({ detail: 'Your password matches the other portal.', suggested_role: other.role }, 403)
      return errorResponse('Email or password is incorrect.', 401)
    }
    const { hash: _hash, store_slug, store_slugs, ...profile } = account
    const selected = stores.find((item) => item.slug === store_slug) || defaultStore
    const user = { ...profile, store: publicStore(selected), stores: (role === 'customer' ? stores : stores.filter((item) => (store_slugs || ['default']).includes(item.slug))).map(publicStore) }
    localStorage.setItem(USER_KEY, JSON.stringify(user))
    return jsonResponse({ user }, path.endsWith('register') ? 201 : 200)
  }
  if (path === '/api/auth/logout' && method === 'POST') { localStorage.removeItem(USER_KEY); return jsonResponse({}, 200) }
  if (!session) return errorResponse('Sign in to continue.', 401)
  const role = session.role || 'staff'
  if (['/api/catalog', '/api/dashboard', '/api/sales', '/api/pickup-orders'].includes(path)) releaseLocalHolds(store, saveStore, record)
  if (path === '/api/pickup-orders' || path.startsWith('/api/pickup-orders/')) return localPickup({ path, method, request, store, session, saveStore, record,
    effectiveExpiry, today: localToday, json: jsonResponse, error: errorResponse })
  const updateSession = (next) => {
    localStorage.setItem(USER_KEY, JSON.stringify(next))
    const accounts = safeJson(localStorage.getItem(ACCOUNTS_KEY), [])
    const account = accounts.find((item) => item.id === next.id)
    if (account) {
      account.store_slug = next.store.slug
      account.store_slugs = next.stores.map((item) => item.slug)
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts))
    }
  }
  if (path === '/api/store/select' && method === 'POST') {
    const body = await parseBody(request)
    const selected = stores.find((item) => item.slug === body.slug)
    if (!selected || (role === 'staff' && !(session.stores || [defaultStore]).some((item) => item.slug === selected.slug))) return errorResponse('Store access denied.', 403)
    const user = { ...session, store: publicStore(selected), stores: (role === 'customer' ? stores : session.stores || [defaultStore]).map(publicStore) }
    updateSession(user); return jsonResponse({ user })
  }
  if (role !== 'staff' && !(path === '/api/catalog' && method === 'GET')) return errorResponse('Staff access required.', 403)
  if (path === '/api/store/settings') {
    const selected = stores.find((item) => item.slug === (session.store?.slug || 'default'))
    if (!selected) return errorResponse('Store not found.', 404)
    if (method === 'GET') return jsonResponse(publicStore(selected))
    if (method === 'PATCH') {
      const body = await parseBody(request)
      if (!String(body.name || '').trim() || !['grocery','pharmacy','bakery','general'].includes(body.store_type) || !['INR','USD','EUR','GBP','JPY','AED'].includes(body.currency)) return errorResponse('Enter valid store details.')
      Object.assign(selected, { name: body.name.trim(), store_type: body.store_type, currency: body.currency, logo_url: body.logo_url || '', address: body.address || '', opening_hours: body.opening_hours || '', pickup_instructions: body.pickup_instructions || '', contact_phone: body.contact_phone || '' })
      localStorage.setItem(STORES_KEY, JSON.stringify(stores))
      const user = { ...session, store: publicStore(selected), stores: (session.stores || [defaultStore]).map((s) => s.slug === selected.slug ? publicStore(selected) : s) }
      updateSession(user); return jsonResponse(publicStore(selected))
    }
  }
  if (path === '/api/store/invite' && method === 'POST') {
    const selected = stores.find((item) => item.slug === (session.store?.slug || 'default'))
    if (!selected) return errorResponse('Store not found.', 404)
    selected.invite_code = crypto.randomUUID()
    localStorage.setItem(STORES_KEY, JSON.stringify(stores))
    return jsonResponse({ invite_code: selected.invite_code, store_slug: selected.slug })
  }
  if (path === '/api/store/join' && method === 'POST') {
    const body = await parseBody(request)
    const selected = stores.find((item) => item.slug === body.slug && item.invite_code === body.invite_code && item.invite_code)
    if (!selected) return errorResponse('Invalid store invitation.', 403)
    const memberships = session.stores || [defaultStore]
    const user = { ...session, store: publicStore(selected), stores: [...memberships.filter((s) => s.slug !== selected.slug), publicStore(selected)] }
    updateSession(user); return jsonResponse({ user })
  }
  if (path === '/api/store/create' && method === 'POST') {
    const body = await parseBody(request)
    if (!String(body.name || '').trim()) return errorResponse('Enter your store name.')
    const slug = body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'store'
    const selected = { id: crypto.randomUUID(), slug: slug + '-' + crypto.randomUUID().slice(0, 8), name: body.name.trim(), store_type: body.store_type || 'general', currency: body.currency || 'INR', logo_url: body.logo_url || '' }
    stores.push(selected); localStorage.setItem(STORES_KEY, JSON.stringify(stores))
    const user = { ...session, store: publicStore(selected), stores: [...(session.stores || [defaultStore]), publicStore(selected)] }
    updateSession(user); return jsonResponse({ user }, 201)
  }
  const photoMatch = path.match(/^\/api\/products\/(\d+)\/photo$/)
  if (photoMatch && method === 'POST') {
    const product = store.products.find((p) => p.id === Number(photoMatch[1]))
    if (!product) return errorResponse('Product not found.', 404)
    if ((request.headers.get('content-type') || '').includes('multipart/form-data')) {
      const file = (await request.formData()).get('image')
      if (!file?.type?.startsWith('image/') || file.size > 5 * 1024 * 1024) return errorResponse('Choose an image under 5 MB.')
      product.image_url = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file) })
    } else {
      const body = await parseBody(request)
      if (!/^https?:\/\//i.test(body.image_url || '') || body.image_url.length > 500) return errorResponse('Enter a valid HTTP or HTTPS image URL.')
      product.image_url = body.image_url
    }
    saveStore(store); return jsonResponse(product)
  }
  if (path === '/api/catalog' && method === 'GET') {
    const today = localToday()
    const batches = store.batches.filter((b) => !b.disposed && b.quantity > 0 && b.printed_expiry >= today && effectiveExpiry(b, store.products.find((p) => p.id === b.product_id)) >= today)
      .map((b) => ({ ...b, predicted_expiry: effectiveExpiry(b, store.products.find((p) => p.id === b.product_id)) }))
      .sort((a, b) => a.predicted_expiry.localeCompare(b.predicted_expiry) || a.id - b.id)
    const ids = new Set(batches.map((b) => b.product_id))
    return jsonResponse({ store: publicStore(stores.find((item) => item.slug === session.store?.slug) || defaultStore), products: store.products.filter((p) => ids.has(p.id)), batches })
  }
  if (path === '/api/dashboard' && method === 'GET') return jsonResponse(dashboard(store))
  if (path === '/api/simulate-temp' && method === 'POST') {
    const body = await parseBody(request)
    const zones = { DAIRY: /dairy|milk|cheese|ghee|yogurt|curd|paneer/i, PRODUCE: /fruit|vegetable|produce/i, MEAT: /meat|fish|poultry|seafood/i, PHARMA: /pharma|medicine|medical|health|^MED-/i }
    const zone = String(body.zone || 'ALL').toUpperCase()
    const offset = Number(body.temp_offset)
    if ((zone !== 'ALL' && !zones[zone]) || !Number.isFinite(offset) || offset < -2 || offset > 10) return errorResponse('Invalid zone or temperature offset.')
    const products = new Map(store.products.map((p) => [p.id, p]))
    for (const b of store.batches) {
      const p = products.get(b.product_id)
      if (!p || b.disposed || b.quantity <= 0 || (zone !== 'ALL' && !zones[zone].test(`${p.sku} ${p.category} ${p.name}`))) continue
      b.baseline_temp ??= b.current_temp
      b.current_temp = Math.round((b.baseline_temp + offset) * 100) / 100
    }
    saveStore(store); return jsonResponse(dashboard(store))
  }
  if (path === '/api/reset-simulation' && method === 'POST') {
    for (const b of store.batches) if (b.baseline_temp != null) { b.current_temp = b.baseline_temp; delete b.baseline_temp }
    saveStore(store); return jsonResponse(dashboard(store))
  }
  if (path === '/api/products' && method === 'GET') return jsonResponse(store.products)
  if (path === '/api/products' && method === 'POST') {
    const body = await parseBody(request)
    if (!body.name || !body.sku) return errorResponse('Product name and SKU are required.')
    if (store.products.some((item) => item.sku.toLowerCase() === String(body.sku).toLowerCase())) return errorResponse('That SKU already exists.')
    const product = { id: store.nextProductId++, sku: String(body.sku).trim(), name: String(body.name).trim(), category: body.category || 'Grocery', base_price: Number(body.base_price) || 0, optimal_temp: Number(body.optimal_temp) || 4, baseline_daily_demand: Number(body.baseline_daily_demand) || 0, dispensing_class: ['OTC', 'Rx'].includes(body.dispensing_class) ? body.dispensing_class : '', pack_size: body.pack_size || '', key_details: body.key_details || '', image_url: body.image_url || resolveImage(body.name, body.category) }
    store.products.push(product); saveStore(store); return jsonResponse(product, 201)
  }
  if (path === '/api/batches' && method === 'GET') return jsonResponse(dashboard(store).batches)
  const adjustMatch = path.match(/^\/api\/batches\/(\d+)\/adjust$/)
  if (adjustMatch && method === 'POST') {
    const body = await parseBody(request), batch = store.batches.find((item) => item.id === Number(adjustMatch[1]) && !item.disposed)
    const delta = Number(body.delta), reason = String(body.reason || '').trim()
    if (!batch) return errorResponse('Batch not found.', 404)
    if (!Number.isInteger(delta) || !delta || reason.length < 3) return errorResponse('Enter a non-zero whole unit change and a reason of at least 3 characters.')
    if (batch.quantity + delta < 0) return errorResponse('Adjustment cannot make stock negative.')
    batch.quantity += delta
    const product = store.products.find((item) => item.id === batch.product_id)
    record(store, 'STOCK_ADJUSTED', product, batch, delta, reason, delta * Number(product?.base_price || 0))
    saveStore(store); return jsonResponse({ batch, dashboard: dashboard(store) })
  }
  if (path === '/api/batches' && method === 'POST') {
    const body = await parseBody(request)
    const product = store.products.find((item) => item.id === Number(body.product_id))
    if (!product) return errorResponse('Choose a product before adding stock.')
    const received_date = body.received_date || localToday()
    const batch = { id: store.nextBatchId++, product_id: product.id, quantity: Number(body.quantity) || 0, received_date, printed_expiry: body.printed_expiry, current_temp: Number(body.current_temp ?? product.optimal_temp), markdown_percent: null, disposed: false }
    if (!batch.printed_expiry || dateDistance(batch.printed_expiry, received_date) < 0) return errorResponse('Expiry date must be on or after the received date.')
    store.batches.push(batch); record(store, 'STOCK_ADDED', product, batch, batch.quantity, `${batch.quantity} units received; printed expiry ${batch.printed_expiry}.`); saveStore(store)
    return jsonResponse(dashboard(store).batches.find((item) => item.id === batch.id), 201)
  }
  if (path === '/api/apply-markdown' && method === 'POST') {
    const body = await parseBody(request)
    const requested = Array.isArray(body.batch_ids) ? new Set(body.batch_ids.map(Number)) : null
    const current = dashboard(store)
    const eligible = current.batches.filter((item) => !item.disposed && ['AT_RISK', 'CRITICAL'].includes(item.status) && (!requested || requested.has(Number(item.id))))
    const updated_batches = []
    for (const item of eligible) {
      const batch = store.batches.find((row) => row.id === Number(item.id))
      const product = store.products.find((row) => row.id === Number(item.product_id))
      if (!batch || !product) continue
      const discount_percent = Number(item.waste_risk?.recommended_discount_percent) || 20
      if (Number(batch.markdown_percent) !== discount_percent) {
        batch.markdown_percent = discount_percent
        record(store, 'MARKDOWN_APPLIED', product, batch, -batch.quantity, `${discount_percent}% dynamic markdown applied.`, Number(item.waste_risk?.estimated_waste_units || 0) * product.base_price * discount_percent / 100)
      }
      updated_batches.push({ batch_id: batch.id, discount_percent, status: item.status })
    }
    saveStore(store)
    return jsonResponse({ updated_batches, count: updated_batches.length, dashboard: dashboard(store) })
  }
  const markdownMatch = path.match(/^\/api\/batches\/(\d+)\/markdown$/)
  if (markdownMatch && method === 'POST') {
    const batch = store.batches.find((item) => item.id === Number(markdownMatch[1]))
    if (!batch) return errorResponse('Batch not found.', 404)
    const product = store.products.find((item) => item.id === batch.product_id)
    const enriched = dashboard(store).batches.find((item) => item.id === batch.id)
    if (!['AT_RISK', 'CRITICAL'].includes(enriched.status)) return errorResponse('This batch is not eligible for a markdown.', 409)
    const discount_percent = enriched.waste_risk.recommended_discount_percent || 20
    batch.markdown_percent = discount_percent
    record(store, 'MARKDOWN_APPLIED', product, batch, -batch.quantity, `${discount_percent}% dynamic markdown applied.`, enriched.waste_risk.estimated_waste_units * product.base_price * discount_percent / 100)
    saveStore(store); return jsonResponse({ discount_percent, dashboard: dashboard(store) })
  }
  const disposeMatch = path.match(/^\/api\/batches\/(\d+)\/dispose$/)
  if (disposeMatch && method === 'POST') {
    const batch = store.batches.find((item) => item.id === Number(disposeMatch[1]))
    if (!batch) return errorResponse('Batch not found.', 404)
    const product = store.products.find((item) => item.id === batch.product_id)
    const disposed_units = batch.quantity; batch.quantity = 0; batch.disposed = true
    record(store, 'BATCH_EXPIRED_DISPOSED', product, batch, -disposed_units, `${disposed_units} expired units disposed.`, -disposed_units * product.base_price)
    saveStore(store); return jsonResponse({ disposed_units, dashboard: dashboard(store) })
  }
  const deleteMatch = path.match(/^\/api\/batches\/(\d+)$/)
  if (deleteMatch && method === 'DELETE') {
    const batch = store.batches.find((item) => item.id === Number(deleteMatch[1]))
    if (!batch) return errorResponse('Batch not found.', 404)
    const product = store.products.find((item) => item.id === batch.product_id)
    record(store, 'BATCH_DELETED', product, batch, -batch.quantity, 'Batch record deleted by staff.')
    store.batches = store.batches.filter((item) => item.id !== batch.id)
    saveStore(store); return jsonResponse({ deleted_batch_id: batch.id, dashboard: dashboard(store) })
  }
  if (path === '/api/sales' && method === 'POST') {
    const body = await parseBody(request)
    const product = store.products.find((item) => item.id === Number(body.product_id))
    const units_sold = Number(body.units_sold)
    if (!product || !Number.isInteger(units_sold) || units_sold < 1) return errorResponse('Choose a product and enter a whole number of units.')
    const available = store.batches.filter((item) => item.product_id === product.id && !item.disposed && item.quantity > 0 && item.printed_expiry >= localToday() && effectiveExpiry(item, product) >= localToday()).sort((a, b) => effectiveExpiry(a, product).localeCompare(effectiveExpiry(b, product)))
    const on_hand = available.reduce((sum, item) => sum + item.quantity, 0)
    if (units_sold > on_hand) return errorResponse(`Only ${on_hand} units are available.`)
    let remaining = units_sold; let total = 0
    for (const batch of available) { const used = Math.min(batch.quantity, remaining); total += used * product.base_price * (1 - (batch.markdown_percent || 0) / 100); batch.quantity -= used; remaining -= used; if (!remaining) break }
    const sale = { id: store.nextSaleId++, product_id: product.id, units_sold, date: localToday() }; store.sales.push(sale)
    record(store, 'SALE_RECORDED', product, null, -units_sold, `${units_sold} units sold; stock allocated by FEFO.`, total)
    saveStore(store); return jsonResponse(role === 'staff' ? { ...sale, total, dashboard: dashboard(store) } : { ...sale, total }, 201)
  }
  if (path === '/api/store/clear' && method === 'POST') {
    const body = await parseBody(request); if (body.confirm !== 'CLEAR ALL DATA') return errorResponse('Type the confirmation phrase to clear this store.')
    const clean = emptyStore(); saveStore(clean); return jsonResponse(dashboard(clean))
  }
  if (path === '/api/store/demo' && method === 'POST') return errorResponse('The browser demo starts empty. Add your own products to try the workflow.', 400)
  if (path === '/api/history' && method === 'GET') {
    let items = store.history.slice()
    const action = url.searchParams.get('action_type'); if (action && action !== 'ALL') items = items.filter((item) => item.action_type === action)
    const search = (url.searchParams.get('search') || '').toLowerCase(); if (search) items = items.filter((item) => `${item.product_name} ${item.sku}`.toLowerCase().includes(search))
    const range = url.searchParams.get('date_range') || '30d'; const cutoff = range === 'today' ? localToday() : ({ '7d': plusDays(localToday(), -7), '30d': plusDays(localToday(), -30), '90d': plusDays(localToday(), -90) })[range]
    if (cutoff) items = items.filter((item) => item.timestamp.slice(0, 10) >= cutoff)
    const all = store.history
    return jsonResponse({ items, summary: summarizeHistory(all) })
  }
  if (path === '/api/history/export' && method === 'GET') {
    const items = store.history; const quote = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
    const csv = [['Timestamp','Staff','Action','Product','SKU','Batch','Quantity delta','Financial impact','Details'], ...items.map((item) => [item.timestamp,item.staff_name,item.action_type,item.product_name,item.sku,item.batch_id,item.quantity_delta,item.financial_impact,item.details])].map((row) => row.map(quote).join(',')).join('\r\n')
    return new Response(csv, { headers: { 'Content-Type': 'text/csv;charset=utf-8', 'Content-Disposition': 'attachment; filename="freshstock-history.csv"' } })
  }
  if (path === '/api/import-inventory-csv' && method === 'POST') {
    const form = await request.formData(); const file = form.get('file'); if (!file) return errorResponse('Choose a CSV file first.')
    const existingSkus = new Set(form.get('skip_existing') === '1' ? store.products.map((p) => p.sku.toUpperCase()) : [])
    const lines = (await file.text()).replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean)
    const parseLine = (line) => { const cells = []; let value = ''; let quoted = false; for (let i=0;i<line.length;i++) { const c=line[i]; if (c==='"' && line[i+1]==='"' && quoted) { value+='"'; i++ } else if (c==='"') quoted=!quoted; else if (c===',' && !quoted) { cells.push(value.trim()); value='' } else value+=c } cells.push(value.trim()); return cells }
    const headers = (parseLine(lines.shift() || '')).map((x) => x.toLowerCase().replace(/\s+/g, '_')); let imported_batches = 0
    for (const line of lines) { const row = Object.fromEntries(parseLine(line).map((value,index)=>[headers[index],value])); row.product_name ||= row.product || row.name; row.base_price ||= row.unit_price; row.image_url ||= row.product_image_url; if (!row.sku || !row.product_name || row.quantity === '' || !row.printed_expiry) continue
      const category = row.category || 'Grocery'
      const defaultTemp = /fruit|vegetable|dairy|meat|produce/i.test(category) ? 4 : 20
      const prior = Number(row.daily_demand_prior || row.daily_demand_forecast) || 0
      row.pack_size ||= row.unit_size || row.size || ''; row.key_details ||= row.ingredients || row.product_details || ''
      let product = store.products.find((item)=>item.sku.toLowerCase()===row.sku.toLowerCase()); if (!product) { product={id:store.nextProductId++,sku:row.sku,name:row.product_name,category,base_price:Number(row.base_price)||0,optimal_temp:Number(row.optimal_temp)||defaultTemp,baseline_daily_demand:prior,dispensing_class:({otc:'OTC',rx:'Rx'})[String(row.dispensing_class || '').toLowerCase()] || '',pack_size:row.pack_size,key_details:row.key_details,image_url:/^https?:\/\//i.test(row.image_url || '') ? row.image_url : resolveImage(row.product_name, category)}; store.products.push(product) }
      else if (prior > 0 && !(Number(product.baseline_daily_demand) > 0)) product.baseline_daily_demand=prior
      if (/^https?:\/\//i.test(row.image_url || '')) product.image_url = row.image_url
      if (!product.image_url) product.image_url = resolveImage(row.product_name, category)
      if (existingSkus.has(row.sku.toUpperCase())) continue
      const printedExpiry = row.printed_expiry
      const receivedDate = row.received_date || (printedExpiry < localToday() ? printedExpiry : localToday())
      const batch={id:store.nextBatchId++,product_id:product.id,quantity:Number(row.quantity),received_date:receivedDate,printed_expiry:printedExpiry,current_temp:Number(row.current_temp || row.optimal_temp || product.optimal_temp),markdown_percent:null,disposed:false}; store.batches.push(batch); record(store,'STOCK_ADDED',product,batch,batch.quantity,`${batch.quantity} units imported from CSV.`); imported_batches++ }
    if (!imported_batches && !existingSkus.size) return errorResponse('No valid inventory rows were found.')
    saveStore(store); return jsonResponse({ imported_batches, dashboard: dashboard(store) })
  }
  if (path === '/api/scan-label' && method === 'POST') {
    const form = await request.formData(); const file = form.get('file'); const name = String(file?.name || '').replace(/\.[^.]+$/, '').replace(/[_-]+/g,' '); const text = name
    const batch_number = name.match(/(?:batch|lot)\s*#?\s*([a-z0-9-]+)/i)?.[1] || ''
    const quantity = Number(name.match(/(?:qty|quantity)\s*[:#-]?\s*(\d+)/i)?.[1]) || null
    const expiryRaw = name.match(/(?:exp|expiry)\s*[:#-]?\s*(\d{4}-\d{2}-\d{2})/i)?.[1] || ''
    const sku = text.match(/(?:SKU|ITEM\s*NO)\s*[:#-]?\s*([A-Z0-9-]+)/i)?.[1] || ''
    const temp = Number(text.match(/(?:STORE|STORAGE)\s*(?:AT|TEMP(?:ERATURE)?)?\s*[:#-]?\s*(-?\d+(?:\.\d+)?)\s*°?\s*C/i)?.[1])
    return jsonResponse({ product_name: '', sku, batch_number, quantity, expiry_date: expiryRaw, printed_expiry: expiryRaw, recommended_storage_temp: Number.isFinite(temp) ? temp : null, parser: 'browser-fallback', message: 'Browser demo cannot read image text automatically. Enter the label details manually.' })
  }
  if (path === '/api/trigger-alerts' && method === 'POST') {
    const data = dashboard(store); const risk = data.batches.filter((item)=>!item.disposed && item.quantity>0 && ['AT_RISK','CRITICAL'].includes(item.status))
    const discount_tags = risk.map((item)=>({tag_id:`batch-${item.id}`,batch_id:item.id,product_name:item.product_name,sku:item.sku,quantity:item.quantity,status:item.status,discount_percent:item.markdown_percent||item.waste_risk.recommended_discount_percent||20,original_price:item.base_price,sale_price:Number((item.base_price*(1-(item.markdown_percent||item.waste_risk.recommended_discount_percent||20)/100)).toFixed(2)),predicted_expiry:item.predicted_expiry,tag_text:'Help this batch sell before its AI-predicted expiry.'}))
    const notifications = risk.length ? [{id:'near-expiry',kind:'near_expiry',subject:`${risk.length} batch${risk.length===1?'':'es'} need attention`,recipient_label:'Store manager',channels:['WhatsApp','Email'],whatsapp:{text:risk.map((item)=>`${item.product_name} (${item.quantity} units) · use by ${item.predicted_expiry} · ${item.waste_risk.recommended_discount_percent}% suggested`).join('\n')},email:{subject:'Near-expiry inventory alert',body:risk.map((item)=>`${item.product_name} · ${item.quantity} units · predicted expiry ${item.predicted_expiry}`).join('\n')}}] : []
    return jsonResponse({triggered_at:new Date().toISOString(),simulated:true,email_delivery:{sent:false,recipient_count:0,reason:'browser_demo'},summary:{at_risk_batches:risk.length,discount_tags:discount_tags.length,supplier_reorders:0},discount_tags,notifications,reorder_alerts:[]})
  }
  return errorResponse(`Browser demo does not support ${method} ${path}.`, 404)
}

export function installLocalApi() {
  if (window.__FRESHSTOCK_API_INSTALLED__) return
  const originalFetch = window.fetch.bind(window)
  const isPages = location.hostname.endsWith('.github.io')
  const remoteApi = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '')
  // GitHub Pages uses browser storage only when no remote Django API was
  // configured at build time. A configured API takes precedence on Pages.
  window.__FRESHSTOCK_LOCAL_MODE__ = isPages && !remoteApi
  window.__FRESHSTOCK_API_INSTALLED__ = true
  window.fetch = async (input, init) => {
    const requestUrl = input instanceof Request ? input.url : String(input)
    const url = new URL(requestUrl, location.href)
    if (!url.pathname.includes('/api/')) return originalFetch(input, init)
    if (window.__FRESHSTOCK_LOCAL_MODE__) return routeLocalApi(input, init)
    if (remoteApi && !url.origin.includes(location.host)) return originalFetch(input, init)
    if (remoteApi) {
      const target = new URL(`${url.pathname}${url.search}`.replace(/^\/Predict\//, '/'), remoteApi)
      const apiInit = { ...init, headers: new Headers(init?.headers || (input instanceof Request ? input.headers : undefined)) }
      const token = localStorage.getItem('freshstock-access-token')
      if (token) apiInit.headers.set('Authorization', `Bearer ${token}`)
      try {
        // Once a shared API is configured, never silently switch to per-browser
        // storage: that would make separate devices appear connected when they are not.
        const response = await originalFetch(target, apiInit)
        if (url.pathname === '/api/auth/me' && response.status === 401) localStorage.removeItem('freshstock-access-token')
        if ((url.pathname === '/api/auth/login' || url.pathname === '/api/auth/register') && response.ok) {
          const body = await response.clone().json().catch(() => ({}))
          if (body.access_token) localStorage.setItem('freshstock-access-token', body.access_token)
        }
        if (url.pathname === '/api/auth/logout' && response.ok) localStorage.removeItem('freshstock-access-token')
        return response
      } catch {
        return new Response(JSON.stringify({ detail: 'The shared inventory server is unavailable. Check your connection and try again.' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        })
      }
    }
    const apiInit = { ...init, headers: new Headers(init?.headers || (input instanceof Request ? input.headers : undefined)) }
    const token = localStorage.getItem('freshstock-access-token')
    if (token) apiInit.headers.set('Authorization', `Bearer ${token}`)
    try {
      const response = await originalFetch(input, apiInit)
      if (url.pathname === '/api/auth/me' && response.status === 401) localStorage.removeItem('freshstock-access-token')
      if ((url.pathname === '/api/auth/login' || url.pathname === '/api/auth/register') && response.ok) {
        const body = await response.clone().json().catch(() => ({}))
        if (body.access_token) localStorage.setItem('freshstock-access-token', body.access_token)
      }
      if (url.pathname === '/api/auth/logout' && response.ok) localStorage.removeItem('freshstock-access-token')
      return response
    } catch { return routeLocalApi(input, init) }
  }
}
