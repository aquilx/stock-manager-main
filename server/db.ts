import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'

export const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(process.cwd(), 'data')

const SCHEMA = `
CREATE TABLE IF NOT EXISTS stores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS brands (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand_id INTEGER NOT NULL REFERENCES brands(id),
  style_no TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  cost_cents INTEGER,
  sale_cents INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS skus (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id),
  color TEXT NOT NULL,
  size TEXT NOT NULL,
  cost_cents INTEGER,
  sale_cents INTEGER,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  UNIQUE (product_id, color, size)
);
CREATE TABLE IF NOT EXISTS barcodes (
  code TEXT PRIMARY KEY,
  sku_id INTEGER REFERENCES skus(id),
  product_id INTEGER REFERENCES products(id),
  created_at TEXT NOT NULL,
  CHECK ((sku_id IS NULL) <> (product_id IS NULL))
);
CREATE TABLE IF NOT EXISTS stock (
  store_id INTEGER NOT NULL REFERENCES stores(id),
  sku_id INTEGER NOT NULL REFERENCES skus(id),
  qty INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (store_id, sku_id)
);
CREATE TABLE IF NOT EXISTS stock_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL REFERENCES stores(id),
  kind TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  item_count INTEGER NOT NULL,
  total_qty INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'done',
  client_token TEXT UNIQUE,
  voids_batch_id INTEGER,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS stock_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id INTEGER NOT NULL REFERENCES stock_batches(id),
  store_id INTEGER NOT NULL,
  sku_id INTEGER NOT NULL REFERENCES skus(id),
  kind TEXT NOT NULL,
  qty INTEGER NOT NULL,
  unit_price_cents INTEGER,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_skus_product ON skus(product_id);
CREATE INDEX IF NOT EXISTS idx_products_brand ON products(brand_id);
CREATE INDEX IF NOT EXISTS idx_movements_batch ON stock_movements(batch_id);
CREATE INDEX IF NOT EXISTS idx_movements_sku ON stock_movements(sku_id);
CREATE INDEX IF NOT EXISTS idx_batches_store_time ON stock_batches(store_id, created_at);
`

const DEFAULT_SETTINGS: Record<string, string> = {
  auto_backup_enabled: '1',
  auto_backup_retention: '7',
  last_auto_backup_at: '',
}

export function applySchema(db: DatabaseSync): void {
  db.exec(SCHEMA)
  const stmt = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)')
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) stmt.run(key, value)
}

export function openDatabase(file: string): DatabaseSync {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `)
  applySchema(db)
  return db
}

export function toLocalIso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export function nowIso(): string {
  return toLocalIso(new Date())
}

export function todayStr(): string {
  return nowIso().slice(0, 10)
}

export function getSettingsMap(db: DatabaseSync): Record<string, string> {
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]
  const map = { ...DEFAULT_SETTINGS }
  for (const row of rows) map[row.key] = row.value
  return map
}

export function writeSetting(db: DatabaseSync, key: string, value: string): void {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
}
