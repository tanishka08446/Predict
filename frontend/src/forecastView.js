const DAY_MS = 86400000

export function todayISO() {
  const now = new Date()
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())).toISOString().slice(0, 10)
}

export function forecastState(batch, today = todayISO()) {
  if (!batch) return 'empty'
  if (batch.disposed || Number(batch.quantity) <= 0) return 'out'
  if (batch.predicted_expiry < today || batch.printed_expiry < today) return 'expired'
  if (batch.waste_risk?.has_demand_data === false || !batch.waste_risk?.daily_forecast?.length) return 'unassessed'
  return 'ready'
}

export function sellingDays(batch, today = todayISO()) {
  if (!batch) return 0
  const expiry = [batch.predicted_expiry, batch.printed_expiry].filter(Boolean).sort()[0]
  return expiry && expiry >= today ? Math.round((Date.parse(expiry) - Date.parse(today)) / DAY_MS) + 1 : 0
}

export function preferredForecast(batches, today = todayISO()) {
  return batches.find((batch) => forecastState(batch, today) === 'ready')
    || batches.find((batch) => forecastState(batch, today) === 'unassessed')
    || batches[0]
}

export function makeChartData(batch, today = todayISO()) {
  if (forecastState(batch, today) !== 'ready') return []
  const expiry = [batch.predicted_expiry, batch.printed_expiry].filter(Boolean).sort()[0]
  const days = [...batch.waste_risk.daily_forecast]
    .filter((day) => day.date >= today && day.date <= expiry)
    .sort((a, b) => a.date.localeCompare(b.date))
  let remaining = Number(batch.quantity) || 0
  // Long shelf lives are grouped into weeks to keep the chart readable.
  const period = days.length > 45 ? 7 : 1
  const points = []
  for (let i = 0; i < days.length; i += period) {
    const group = days.slice(i, i + period)
    const demand = group.reduce((sum, day) => sum + Math.max(0, Number(day.predicted_units) || 0), 0)
    remaining = Math.max(0, remaining - demand)
    points.push({ date: group.at(-1).date, demand: Number(demand.toFixed(1)), remaining: Number(remaining.toFixed(1)), startingStock: Number(batch.quantity) || 0 })
  }
  return points
}

// Portfolio forecasts include only batches with a selling window and demand
// evidence. Keep the remainder of each batch when its selling window ends.
export function portfolioChartData(batches, today = todayISO()) {
  const ready = batches.filter((batch) => forecastState(batch, today) === 'ready')
  if (!ready.length) return []
  const dates = new Map()
  let startingStock = 0
  for (const batch of ready) {
    let stock = Number(batch.quantity) || 0
    startingStock += stock
    for (const day of [...batch.waste_risk.daily_forecast].sort((a, b) => a.date.localeCompare(b.date))) {
      if (day.date < today || day.date > batch.predicted_expiry || day.date > batch.printed_expiry) continue
      const demand = Math.max(0, Number(day.predicted_units) || 0)
      const sold = Math.min(stock, demand)
      stock -= sold
      const point = dates.get(day.date) || { demand: 0, sold: 0 }
      point.demand += demand
      point.sold += sold
      dates.set(day.date, point)
    }
  }
  let remaining = startingStock
  const daily = [...dates].sort(([a], [b]) => a.localeCompare(b)).map(([date, point]) => {
    remaining = Math.max(0, remaining - point.sold)
    return { date, demand: point.demand, remaining, startingStock }
  })
  const period = daily.length > 45 ? 7 : 1
  const points = []
  for (let i = 0; i < daily.length; i += period) {
    const group = daily.slice(i, i + period)
    points.push({ date: group.at(-1).date, demand: Number(group.reduce((sum, point) => sum + point.demand, 0).toFixed(1)),
      remaining: Number(group.at(-1).remaining.toFixed(1)), startingStock })
  }
  return points
}

export function expiryDistribution(batches, today = todayISO()) {
  const buckets = [
    { name: 'Expired', units: 0 }, { name: 'Today', units: 0 }, { name: '1–3 days', units: 0 },
    { name: '4–7 days', units: 0 }, { name: '8–30 days', units: 0 }, { name: '31+ days', units: 0 },
  ]
  for (const batch of batches) {
    if (batch.disposed || Number(batch.quantity) <= 0) continue
    const expiry = [batch.predicted_expiry, batch.printed_expiry].filter(Boolean).sort()[0]
    if (!expiry) continue
    const days = Math.round((Date.parse(expiry) - Date.parse(today)) / DAY_MS)
    const index = days < 0 ? 0 : days === 0 ? 1 : days <= 3 ? 2 : days <= 7 ? 3 : days <= 30 ? 4 : 5
    buckets[index].units += Number(batch.quantity) || 0
  }
  return buckets
}
