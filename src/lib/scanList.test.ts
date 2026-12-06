import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scanListReducer, type ScanLine } from './scanList'
import type { SkuView } from '../../shared/types'

const sku = (id: number, price: number | null = null): SkuView => ({
  id, product_id: 1, color: '蓝色', size: String(id), cost_cents: null, sale_cents: null, status: 'active',
  product_name: '牛仔裤', style_no: '', brand_name: 'XX', price_cents: price,
})

test('two rapid adds of the same sku give one line with qty 2', () => {
  let s: ScanLine[] = []
  s = scanListReducer(s, { type: 'add', sku: sku(1) })
  s = scanListReducer(s, { type: 'add', sku: sku(1) })
  assert.equal(s.length, 1)
  assert.equal(s[0].qty, 2)
})

test('re-adding moves the line to the top', () => {
  let s: ScanLine[] = []
  for (const id of [1, 2, 1]) s = scanListReducer(s, { type: 'add', sku: sku(id) })
  assert.equal(s[0].sku.id, 1)
  assert.equal(s[0].qty, 2)
  assert.equal(s[1].sku.id, 2)
})

test('new line defaults unit price to sku price', () => {
  const s = scanListReducer([], { type: 'add', sku: sku(1, 9900) })
  assert.equal(s[0].unit_price_cents, 9900)
})

test('setQty to 0 removes the line; clear empties', () => {
  let s = scanListReducer([], { type: 'add', sku: sku(1) })
  s = scanListReducer(s, { type: 'add', sku: sku(2) })
  s = scanListReducer(s, { type: 'setQty', sku_id: 1, qty: 0 })
  assert.deepEqual(s.map((l) => l.sku.id), [2])
  s = scanListReducer(s, { type: 'setQty', sku_id: 2, qty: 5 })
  assert.equal(s[0].qty, 5)
  assert.deepEqual(scanListReducer(s, { type: 'clear' }), [])
})

test('remove and setPrice', () => {
  let s = scanListReducer([], { type: 'add', sku: sku(1) })
  s = scanListReducer(s, { type: 'setPrice', sku_id: 1, cents: 1200 })
  assert.equal(s[0].unit_price_cents, 1200)
  s = scanListReducer(s, { type: 'remove', sku_id: 1 })
  assert.equal(s.length, 0)
})

test('add with qty adds that many pieces at once (size grid entry)', () => {
  let s: ScanLine[] = scanListReducer([], { type: 'add', sku: sku(1), qty: 5 })
  assert.equal(s[0].qty, 5)
  s = scanListReducer(s, { type: 'add', sku: sku(1), qty: 3 })
  assert.equal(s.length, 1)
  assert.equal(s[0].qty, 8)
})
