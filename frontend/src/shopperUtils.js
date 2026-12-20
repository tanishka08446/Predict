const DAY = 86400000

export function isPharmacy(p) {
  return /^(MED|PHR)-|\b(rx|otc|prescription)\b|pharma|medicine|medical|health|drug|tablet|caplet|capsule|insulin|antibiotic|pain relief|vitamin|supplement|diabetes|first aid|injectable|bandage|eye care|ear care|skin care|fever|cough|allergy|chronic care|digestive|gut health|heart|cold/i.test(`${p.sku || ''} ${p.category || ''} ${p.name || ''}`)
}

export function dispensingClass(p) {
  const value = String(p.dispensing_class || '').toUpperCase()
  if (value === 'OTC') return 'OTC'
  if (value === 'RX') return 'Rx'
  if (/\bOTC\b/i.test(p.category || '')) return 'OTC'
  if (/\bRx\b|prescription/i.test(p.category || '')) return 'Rx'
  return 'Review'
}

export function freshLabel(expiry, now = new Date()) {
  if (!expiry) return 'Expiry unavailable'
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const days = Math.round((Date.parse(expiry + 'T00:00:00Z') - today) / DAY)
  const date = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(expiry + 'T00:00:00Z'))
  if (days < 0) return `Expired ${date}`
  return `Fresh until ${date} (${days === 0 ? 'today' : days === 1 ? '1 day left' : days + ' days left'})`
}

export function shopperProducts(products, batches) {
  const byProduct = new Map()
  for (const b of batches) {
    if (b.disposed || Number(b.quantity) <= 0) continue
    if (!byProduct.has(b.product_id)) byProduct.set(b.product_id, [])
    byProduct.get(b.product_id).push(b)
  }
  return products.map((p) => {
    const lots = (byProduct.get(p.id) || []).sort((a, b) =>
      a.predicted_expiry.localeCompare(b.predicted_expiry) || a.printed_expiry.localeCompare(b.printed_expiry) || a.id - b.id)
    return { ...p, lots, stock: lots.reduce((n, b) => n + Number(b.quantity), 0), expiry: lots[0]?.predicted_expiry,
      discount: isPharmacy(p) ? 0 : Number(lots[0]?.markdown_percent) || 0 }
  }).filter((p) => p.stock > 0)
}

export function quoteProduct(product, quantity) {
  let left = quantity, total = 0
  for (const lot of product.lots) {
    const take = Math.min(left, Number(lot.quantity))
    const discount = isPharmacy(product) ? 0 : Number(lot.markdown_percent) || 0
    total += take * Number(product.base_price) * (1 - discount / 100)
    left -= take
    if (left <= 0) break
  }
  const original = quantity * Number(product.base_price)
  return { total, savings: original - total, available: left <= 0 }
}
