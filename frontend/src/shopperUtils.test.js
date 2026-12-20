import test from 'node:test'
import assert from 'node:assert/strict'
import { dispensingClass, freshLabel, isPharmacy, quoteProduct, shopperProducts } from './shopperUtils.js'

test('prices mixed FEFO lots without discounting medicines', () => {
  const products = [{ id: 1, name: 'Grapes', sku: 'F1', category: 'Fruit', base_price: 69 },
    { id: 2, name: 'Vitamin tablets', sku: 'MED-1', category: 'Pharmacy', base_price: 100 }]
  const batches = [
    { id: 2, product_id: 1, quantity: 3, predicted_expiry: '2026-12-24', printed_expiry: '2026-12-24' },
    { id: 1, product_id: 1, quantity: 1, predicted_expiry: '2026-12-22', printed_expiry: '2026-12-22', markdown_percent: 50 },
    { id: 3, product_id: 2, quantity: 2, predicted_expiry: '2026-12-24', printed_expiry: '2026-12-24', markdown_percent: 50 },
  ]
  const [fruit, medicine] = shopperProducts(products, batches)
  assert.equal(fruit.discount, 50)
  assert.deepEqual(quoteProduct(fruit, 2), { total: 103.5, savings: 34.5, available: true })
  assert.equal(isPharmacy(medicine), true)
  assert.equal(medicine.discount, 0)
  assert.equal(quoteProduct(medicine, 1).total, 100)
})

test('labels dates and avoids guessing medicine classifications', () => {
  assert.equal(freshLabel('2026-12-22', new Date(2026, 11, 20)), 'Fresh until Dec 22 (2 days left)')
  assert.equal(dispensingClass({ category: 'OTC medicines' }), 'OTC')
  assert.equal(dispensingClass({ dispensing_class: 'Rx' }), 'Rx')
  assert.equal(dispensingClass({ category: 'Pharmacy' }), 'Review')
})
