import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openDatabase, nowIso } from './db'
import {
  createStore, deleteSku, ensureBrand, ensureSku, createProduct, registerBarcode, requireActiveStore,
  resolveBarcode, searchProducts, updateProduct, updateStore,
} from './catalog'
import { HttpError } from './http'

const fresh = () => openDatabase(':memory:')

const base = { code: '6901', brand_name: 'XX牌', product_name: '男士牛仔裤', color: '蓝色', size: '32', whole_product: false }

test('registerBarcode without prices binds code to a sku', () => {
  const db = fresh()
  registerBarcode(db, base)
  const r = resolveBarcode(db, '6901')
  assert.equal(r.type, 'sku')
  if (r.type !== 'sku') return
  assert.equal(r.sku.color, '蓝色')
  assert.equal(r.sku.size, '32')
  assert.equal(r.sku.price_cents, null)
  assert.equal(r.sku.brand_name, 'XX牌')
})

test('whole_product barcode resolves to the product with its skus', () => {
  const db = fresh()
  registerBarcode(db, { ...base, whole_product: true })
  const r = resolveBarcode(db, '6901')
  assert.equal(r.type, 'product')
  if (r.type !== 'product') return
  assert.equal(r.product.skus.length, 1)
  assert.equal(r.product.skus[0].color, '蓝色')
})

test('barcode is trimmed and kept as a string (leading zeros matter)', () => {
  const db = fresh()
  registerBarcode(db, { ...base, code: '0069' })
  assert.equal(resolveBarcode(db, ' 0069 ').type, 'sku')
  assert.deepEqual(resolveBarcode(db, '69'), { type: 'unknown', code: '69' })
})

test('registering an already bound barcode returns the existing binding', () => {
  const db = fresh()
  registerBarcode(db, base)
  const second = registerBarcode(db, { ...base, color: '黑色' })
  assert.equal(second.type, 'sku')
  if (second.type === 'sku') assert.equal(second.sku.color, '蓝色')
  const count = (db.prepare('SELECT COUNT(*) AS c FROM skus').get() as { c: number }).c
  assert.equal(count, 1)
})

test('ensureSku returns the same sku for the same color and size', () => {
  const db = fresh()
  const brand = ensureBrand(db, 'YY')
  const p = createProduct(db, { brand_id: brand.id, name: '连衣裙' })
  assert.equal(ensureSku(db, p.id, '白色', 'M').id, ensureSku(db, p.id, '白色', 'M').id)
})

test('deleteSku refuses when movements exist, allows otherwise', () => {
  const db = fresh()
  const brand = ensureBrand(db, 'YY')
  const p = createProduct(db, { brand_id: brand.id, name: '连衣裙' })
  const used = ensureSku(db, p.id, '白色', 'M')
  const unused = ensureSku(db, p.id, '白色', 'L')
  const store = createStore(db, '一店')
  const b = db.prepare("INSERT INTO stock_batches (store_id, kind, item_count, total_qty, created_at) VALUES (?, 'in', 1, 1, ?)").run(store.id, nowIso())
  db.prepare("INSERT INTO stock_movements (batch_id, store_id, sku_id, kind, qty, created_at) VALUES (?, ?, ?, 'in', 1, ?)").run(b.lastInsertRowid, store.id, used.id, nowIso())
  assert.throws(() => deleteSku(db, used.id), (e: unknown) => e instanceof HttpError && e.status === 409 && e.message.includes('停用'))
  assert.doesNotThrow(() => deleteSku(db, unused.id))
})

test('searchProducts finds by barcode and hides inactive by default', () => {
  const db = fresh()
  registerBarcode(db, base)
  const found = searchProducts(db, { q: '6901' })
  assert.equal(found.length, 1)
  updateProduct(db, found[0].id, { status: 'inactive' })
  assert.equal(searchProducts(db, { q: '6901' }).length, 0)
  assert.equal(searchProducts(db, { q: '6901', includeInactive: true }).length, 1)
})

test('requireActiveStore rejects inactive stores with 422', () => {
  const db = fresh()
  const s = createStore(db, '一店')
  assert.equal(requireActiveStore(db, s.id).name, '一店')
  updateStore(db, s.id, { status: 'inactive' })
  assert.throws(() => requireActiveStore(db, s.id), (e: unknown) => e instanceof HttpError && e.status === 422)
  assert.throws(() => requireActiveStore(db, 999), (e: unknown) => e instanceof HttpError && e.status === 422)
})

test('full-width digits from IME are normalised to ASCII', () => {
  const db = fresh()
  registerBarcode(db, { ...base, code: '6901' })
  assert.equal(resolveBarcode(db, '６９０１ ').type, 'sku')
})

test('new barcodes with the same brand + style number join the existing product', () => {
  const db = fresh()
  registerBarcode(db, { ...base, code: 'a1', style_no: 'A102', size: '30' })
  registerBarcode(db, { ...base, code: 'a2', style_no: 'A102', size: '32' })
  registerBarcode(db, { ...base, code: 'a3', style_no: ' A102 ', color: '黑色' })
  const count = (db.prepare('SELECT COUNT(*) AS c FROM products').get() as { c: number }).c
  assert.equal(count, 1)
  const r = resolveBarcode(db, 'a3')
  assert.equal(r.type, 'sku')
  if (r.type === 'sku') assert.equal(r.sku.style_no, 'A102')
})

test('without style number, same brand + name joins; different brand does not', () => {
  const db = fresh()
  registerBarcode(db, { ...base, code: 'b1', size: 'S' })
  registerBarcode(db, { ...base, code: 'b2', size: 'M' })
  registerBarcode(db, { ...base, code: 'b3', brand_name: '别的牌', size: 'M' })
  const count = (db.prepare('SELECT COUNT(*) AS c FROM products').get() as { c: number }).c
  assert.equal(count, 2)
})
