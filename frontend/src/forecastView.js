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
