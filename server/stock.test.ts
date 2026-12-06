import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { DatabaseSync } from 'node:sqlite'
import { openDatabase } from './db'
import { createProduct, createStore, ensureBrand, ensureSku, updateStore } from './catalog'
import { adjustStock, commitBatch, listBatches, queryStock, todaySummary, voidBatch } from './stock'
import { HttpError } from './http'

function setup() {
  const db = openDatabase(':memory:')
  const a = createStore(db, '一店')
  const b = createStore(db, '二店')
  const brand = ensureBrand(db, 'XX牌')
  const p = createProduct(db, { brand_id: brand.id, name: '牛仔裤', style_no: 'A102' })
  const sku = ensureSku(db, p.id, '蓝色', '32')
  const sku2 = ensureSku(db, p.id, '黑色', '30')
  return { db, a, b, p, sku, sku2 }
}

function qtyOf(db: DatabaseSync, storeId: number | undefined, skuId: number): number {
  for (const ps of queryStock(db, { store_id: storeId })) {
    const cell = ps.cells.find((c) => c.sku_id === skuId)
    if (cell) return cell.qty
  }
  throw new Error('sku not found in stock query')
}

test('stock in then out may go negative', () => {
  const { db, a, sku } = setup()
  commitBatch(db, { store_id: a.id, kind: 'in', items: [{ sku_id: sku.id, qty: 3 }] })
  assert.equal(qtyOf(db, a.id, sku.id), 3)
  commitBatch(db, { store_id: a.id, kind: 'out', items: [{ sku_id: sku.id, qty: 5 }] })
  assert.equal(qtyOf(db, a.id, sku.id), -2)
})

test('duplicate sku lines are merged into one movement', () => {
  const { db, a, sku } = setup()
  const batch = commitBatch(db, { store_id: a.id, kind: 'in', items: [{ sku_id: sku.id, qty: 2 }, { sku_id: sku.id, qty: 1 }] })
  assert.equal(batch.items.length, 1)
  assert.equal(batch.items[0].qty, 3)
  assert.equal(batch.total_qty, 3)
})

test('same client_token returns the same batch and applies once', () => {
  const { db, a, sku } = setup()
  const first = commitBatch(db, { store_id: a.id, kind: 'in', items: [{ sku_id: sku.id, qty: 2 }], client_token: 't1' })
  const second = commitBatch(db, { store_id: a.id, kind: 'in', items: [{ sku_id: sku.id, qty: 2 }], client_token: 't1' })
  assert.equal(second.id, first.id)
  assert.equal(qtyOf(db, a.id, sku.id), 2)
})

test('inactive store is rejected with 422', () => {
  const { db, a, sku } = setup()
  updateStore(db, a.id, { status: 'inactive' })
  assert.throws(() => commitBatch(db, { store_id: a.id, kind: 'in', items: [{ sku_id: sku.id, qty: 1 }] }),
    (e: unknown) => e instanceof HttpError && e.status === 422)
})

test('empty items or non-positive qty are rejected', () => {
  const { db, a, sku } = setup()
  assert.throws(() => commitBatch(db, { store_id: a.id, kind: 'in', items: [] }), HttpError)
  assert.throws(() => commitBatch(db, { store_id: a.id, kind: 'in', items: [{ sku_id: sku.id, qty: 0 }] }), HttpError)
})

test('voiding restores stock and cannot be repeated', () => {
  const { db, a, sku } = setup()
  const batch = commitBatch(db, { store_id: a.id, kind: 'in', items: [{ sku_id: sku.id, qty: 4 }] })
  const voided = voidBatch(db, batch.id)
  assert.equal(voided.status, 'voided')
  assert.equal(qtyOf(db, a.id, sku.id), 0)
  assert.throws(() => voidBatch(db, batch.id), (e: unknown) => e instanceof HttpError && e.status === 409)
})

test('voiding an earlier stock-in succeeds even after later sales', () => {
  const { db, a, sku } = setup()
  const inBatch = commitBatch(db, { store_id: a.id, kind: 'in', items: [{ sku_id: sku.id, qty: 5 }] })
  commitBatch(db, { store_id: a.id, kind: 'out', items: [{ sku_id: sku.id, qty: 3 }] })
  voidBatch(db, inBatch.id)
  assert.equal(qtyOf(db, a.id, sku.id), -3)
})

test('the reversal batch itself cannot be voided', () => {
  const { db, a, sku } = setup()
  const batch = commitBatch(db, { store_id: a.id, kind: 'in', items: [{ sku_id: sku.id, qty: 1 }] })
  voidBatch(db, batch.id)
  const reversal = listBatches(db, { store_id: a.id }).items.find((x) => x.voids_batch_id === batch.id)!
  assert.throws(() => voidBatch(db, reversal.id), (e: unknown) => e instanceof HttpError && e.status === 409)
})

test('adjustStock records the difference and is a no-op when equal', () => {
  const { db, a, sku } = setup()
  commitBatch(db, { store_id: a.id, kind: 'in', items: [{ sku_id: sku.id, qty: 7 }] })
  const adj = adjustStock(db, { store_id: a.id, sku_id: sku.id, actual_qty: 10 })
  assert.ok(adj)
  assert.equal(adj!.kind, 'adjust')
  assert.equal(adj!.items[0].qty, 3)
  assert.equal(qtyOf(db, a.id, sku.id), 10)
  assert.equal(adjustStock(db, { store_id: a.id, sku_id: sku.id, actual_qty: 10 }), null)
  const down = adjustStock(db, { store_id: a.id, sku_id: sku.id, actual_qty: 4 })
  assert.equal(down!.items[0].qty, -6)
  assert.equal(down!.total_qty, 6)
})

test('queryStock sums across stores with per-store breakdown', () => {
  const { db, a, b, sku } = setup()
  commitBatch(db, { store_id: a.id, kind: 'in', items: [{ sku_id: sku.id, qty: 2 }] })
  commitBatch(db, { store_id: b.id, kind: 'in', items: [{ sku_id: sku.id, qty: 5 }] })
  const all = queryStock(db, {})
  const cell = all[0].cells.find((c) => c.sku_id === sku.id)!
  assert.equal(cell.qty, 7)
  assert.equal(cell.by_store!.length, 2)
  assert.equal(qtyOf(db, a.id, sku.id), 2)
})

test('queryStock lists zero-qty skus and orders sizes by COMMON_SIZES', () => {
  const { db, a, p, sku2 } = setup()
  ensureSku(db, p.id, '黑色', 'M')
  const [ps] = queryStock(db, { store_id: a.id })
  assert.equal(ps.cells.find((c) => c.sku_id === sku2.id)!.qty, 0)
  assert.deepEqual(ps.sizes, ['M', '30', '32'])
  assert.equal(ps.total, 0)
})

test('queryStock filters by q (style number)', () => {
  const { db, a } = setup()
  assert.equal(queryStock(db, { store_id: a.id, q: 'A102' }).length, 1)
  assert.equal(queryStock(db, { store_id: a.id, q: 'ZZZ' }).length, 0)
})

test('todaySummary counts only in/out/return and ignores voided batches', () => {
  const { db, a, sku } = setup()
  commitBatch(db, { store_id: a.id, kind: 'in', items: [{ sku_id: sku.id, qty: 3 }] })
  commitBatch(db, { store_id: a.id, kind: 'opening', items: [{ sku_id: sku.id, qty: 10 }] })
  commitBatch(db, { store_id: a.id, kind: 'return', items: [{ sku_id: sku.id, qty: 1 }] })
  commitBatch(db, { store_id: a.id, kind: 'out', items: [{ sku_id: sku.id, qty: 2 }] })
  const toVoid = commitBatch(db, { store_id: a.id, kind: 'out', items: [{ sku_id: sku.id, qty: 1 }] })
  voidBatch(db, toVoid.id)
  assert.deepEqual(todaySummary(db, a.id), { in: 3, out: 2, return: 1 })
})

test('listBatches filters by kind', () => {
  const { db, a, sku } = setup()
  commitBatch(db, { store_id: a.id, kind: 'in', items: [{ sku_id: sku.id, qty: 1 }] })
  commitBatch(db, { store_id: a.id, kind: 'return', items: [{ sku_id: sku.id, qty: 1 }] })
  const r = listBatches(db, { kind: 'return' })
  assert.equal(r.total, 1)
  assert.equal(r.items[0].kind, 'return')
})

test('skuStock returns the qty of one sku in one store (0 when none)', async () => {
  const { skuStock } = await import('./stock')
  const { db, a, b, sku, sku2 } = setup()
  commitBatch(db, { store_id: a.id, kind: 'in', items: [{ sku_id: sku.id, qty: 4 }] })
  commitBatch(db, { store_id: b.id, kind: 'in', items: [{ sku_id: sku.id, qty: 9 }] })
  assert.equal(skuStock(db, a.id, sku.id), 4)
  assert.equal(skuStock(db, a.id, sku2.id), 0)
})

test('queryStock returns sku sale_cents', () => {
  const { db, a, p } = setup()
  const priced = ensureSku(db, p.id, '白色', 'S', { sale_cents: 9900 })
  const [ps] = queryStock(db, { store_id: a.id })
  assert.equal(ps.cells.find((c) => c.sku_id === priced.id)!.sale_cents, 9900)
  assert.equal(ps.cells.find((c) => c.sku_id !== priced.id)!.sale_cents, null)
})
