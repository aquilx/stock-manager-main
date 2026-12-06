import { test } from 'node:test'
import assert from 'node:assert/strict'
import { centsToYuan, yuanToCents } from './skuView'

test('blank price stays null (price is optional)', () => {
  assert.equal(yuanToCents(''), null)
  assert.equal(yuanToCents('   '), null)
})

test('yuan text converts to integer cents', () => {
  assert.equal(yuanToCents('12.5'), 1250)
  assert.equal(yuanToCents(' 99 '), 9900)
  assert.equal(yuanToCents('0.1'), 10)
})

test('invalid or negative input becomes null', () => {
  assert.equal(yuanToCents('abc'), null)
  assert.equal(yuanToCents('-3'), null)
})

test('centsToYuan formats for inputs', () => {
  assert.equal(centsToYuan(null), '')
  assert.equal(centsToYuan(9900), '99')
  assert.equal(centsToYuan(1250), '12.50')
})

import { cellToSkuView } from './skuView'
import type { ProductStock, StockCell } from '../../shared/types'

const ps: ProductStock = {
  product: { id: 7, brand_id: 1, brand_name: '森马', style_no: 'A102', name: '牛仔裤', category: '', cost_cents: null, sale_cents: 15900, notes: '', status: 'active' },
  colors: ['蓝色'], sizes: ['32'], cells: [], total: 0,
}
const cell = (over: Partial<StockCell> = {}): StockCell => ({ sku_id: 3, color: '蓝色', size: '32', status: 'active', qty: 2, sale_cents: null, ...over })

test('cellToSkuView falls back to product sale price', () => {
  const v = cellToSkuView(ps, cell())!
  assert.equal(v.price_cents, 15900)
  assert.equal(v.id, 3)
  assert.equal(v.product_id, 7)
  assert.equal(v.brand_name, '森马')
  assert.equal(v.product_name, '牛仔裤')
  assert.equal(v.style_no, 'A102')
  assert.equal(v.color, '蓝色')
  assert.equal(v.size, '32')
})

test('cellToSkuView prefers sku sale price', () => {
  assert.equal(cellToSkuView(ps, cell({ sale_cents: 9900 }))!.price_cents, 9900)
})

test('cellToSkuView returns null for inactive cells', () => {
  assert.equal(cellToSkuView(ps, cell({ status: 'inactive' })), null)
})
