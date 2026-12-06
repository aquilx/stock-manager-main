import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findShortLines, listTotals } from './outList'
import type { ScanLine } from './scanList'
import type { SkuView } from '../../shared/types'

const sku = (id: number): SkuView => ({
  id, product_id: 1, color: '白色', size: 'M', cost_cents: null, sale_cents: null, status: 'active',
  product_name: '连衣裙', style_no: '', brand_name: '太平鸟', price_cents: null,
})
const line = (id: number, qty: number, price: number | null): ScanLine => ({ sku: sku(id), qty, unit_price_cents: price })

test('empty list totals zero pieces and no amount', () => {
  assert.deepEqual(listTotals([]), { qty: 0, amount_cents: null })
})

test('amount is the sum of qty × price when every line has a price', () => {
  assert.deepEqual(listTotals([line(1, 2, 15900), line(2, 1, 8900)]), { qty: 3, amount_cents: 40700 })
})

test('amount is unknown when any line has no price', () => {
  assert.deepEqual(listTotals([line(1, 2, 15900), line(2, 1, null)]), { qty: 3, amount_cents: null })
})

test('short lines are those with known stock below the qty', () => {
  const lines = [line(1, 2, null), line(2, 5, null), line(3, 9, null)]
  assert.deepEqual(findShortLines(lines, { 1: 1, 2: 5 }).map((l) => l.sku.id), [1])
})
