import test from 'node:test'
import assert from 'node:assert/strict'
import { forecastState, makeChartData, preferredForecast, sellingDays } from './forecastView.js'

const today = '2026-12-20'
const expired = { id: 1, quantity: 1, predicted_expiry: '2026-12-03', printed_expiry: '2026-12-03' }
const ready = { id: 2, quantity: 5, predicted_expiry: '2026-12-21', printed_expiry: '2026-12-21',
  waste_risk: { has_demand_data: true, daily_forecast: [
    { date: today, predicted_units: 2 }, { date: '2026-12-21', predicted_units: 4 },
  ] } }

test('selects a sellable forecast instead of an expired batch', () => {
  assert.equal(preferredForecast([expired, ready], today).id, 2)
  assert.equal(forecastState(expired, today), 'expired')
  assert.deepEqual(makeChartData(expired, today), [])
})

test('plots stock after demand and never below zero', () => {
  assert.equal(sellingDays(ready, today), 2)
  assert.deepEqual(makeChartData(ready, today).map((point) => point.remaining), [3, 0])
})

test('does not invent a forecast when sales evidence is absent', () => {
  const batch = { ...ready, waste_risk: { has_demand_data: false, daily_forecast: [] } }
  assert.equal(forecastState(batch, today), 'unassessed')
  assert.deepEqual(makeChartData(batch, today), [])
})
