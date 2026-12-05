import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openDatabase, getSettingsMap, applySchema } from './db'

const TABLES = ['stores', 'brands', 'products', 'skus', 'barcodes', 'stock', 'stock_batches', 'stock_movements', 'settings']

test('openDatabase creates all inventory tables', () => {
  const db = openDatabase(':memory:')
  const names = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name)
  for (const t of TABLES) assert.ok(names.includes(t), `missing table ${t}`)
})

test('schema can be applied twice on the same connection', () => {
  const db = openDatabase(':memory:')
  assert.doesNotThrow(() => applySchema(db))
})

test('default settings include backup retention 7', () => {
  const db = openDatabase(':memory:')
  assert.equal(getSettingsMap(db).auto_backup_retention, '7')
  assert.equal(getSettingsMap(db).auto_backup_enabled, '1')
})

test('barcode must point to exactly one of sku or product', () => {
  const db = openDatabase(':memory:')
  assert.throws(() => db.prepare("INSERT INTO barcodes (code, sku_id, product_id, created_at) VALUES ('x', NULL, NULL, 'now')").run())
})
