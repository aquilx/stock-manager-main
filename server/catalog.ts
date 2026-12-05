import type { DatabaseSync } from 'node:sqlite'
import { nowIso } from './db'
import { HttpError } from './http'
import type {
  ActiveStatus, Brand, Product, ProductDetail, RegisterInput, ScanResult, Sku, SkuView, Store,
} from '../shared/types'

type Row = Record<string, unknown>

export function inTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

function clean(value: unknown): string {
  return String(value ?? '').trim()
}

function required(value: unknown, label: string): string {
  const v = clean(value)
  if (!v) throw new HttpError(422, `${label}不能为空`)
  return v
}

function cents(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? Math.round(n) : null
}

// ─── 门店 ─────────────────────────────────────────────────────────────

export function listStores(db: DatabaseSync, includeInactive = false): Store[] {
  const sql = includeInactive
    ? 'SELECT * FROM stores ORDER BY id'
    : "SELECT * FROM stores WHERE status = 'active' ORDER BY id"
  return db.prepare(sql).all() as unknown as Store[]
}

function getStore(db: DatabaseSync, id: number): Store | undefined {
  return db.prepare('SELECT * FROM stores WHERE id = ?').get(id) as unknown as Store | undefined
}

export function createStore(db: DatabaseSync, name: string): Store {
  const n = required(name, '门店名称')
  if (db.prepare('SELECT 1 FROM stores WHERE name = ?').get(n)) throw new HttpError(409, '已有同名门店')
  const r = db.prepare('INSERT INTO stores (name, created_at) VALUES (?, ?)').run(n, nowIso())
  return getStore(db, Number(r.lastInsertRowid))!
}

export function updateStore(db: DatabaseSync, id: number, patch: { name?: string; status?: ActiveStatus }): Store {
  const current = getStore(db, id)
  if (!current) throw new HttpError(404, '门店不存在')
  const name = patch.name !== undefined ? required(patch.name, '门店名称') : current.name
  if (name !== current.name && db.prepare('SELECT 1 FROM stores WHERE name = ? AND id <> ?').get(name, id)) {
    throw new HttpError(409, '已有同名门店')
  }
  const status = patch.status ?? current.status
  db.prepare('UPDATE stores SET name = ?, status = ? WHERE id = ?').run(name, status, id)
  return getStore(db, id)!
}

export function requireActiveStore(db: DatabaseSync, id: number): Store {
  const store = Number.isInteger(id) ? getStore(db, id) : undefined
  if (!store || store.status !== 'active') throw new HttpError(422, '门店不存在或已停用')
  return store
}

// ─── 品牌 ─────────────────────────────────────────────────────────────

export function listBrands(db: DatabaseSync): Brand[] {
  return db.prepare('SELECT id, name FROM brands ORDER BY name').all() as unknown as Brand[]
}

export function ensureBrand(db: DatabaseSync, name: string): Brand {
  const n = required(name, '品牌')
  const existing = db.prepare('SELECT id, name FROM brands WHERE name = ?').get(n) as unknown as Brand | undefined
  if (existing) return existing
  const r = db.prepare('INSERT INTO brands (name, created_at) VALUES (?, ?)').run(n, nowIso())
  return { id: Number(r.lastInsertRowid), name: n }
}

// ─── 款 ───────────────────────────────────────────────────────────────

const PRODUCT_SELECT = `
  SELECT p.*, b.name AS brand_name,
    (SELECT COUNT(*) FROM skus s WHERE s.product_id = p.id) AS sku_count
  FROM products p JOIN brands b ON b.id = p.brand_id
`

export function searchProducts(db: DatabaseSync, opts: { q?: string; brand_id?: number; includeInactive?: boolean } = {}): Product[] {
  const where: string[] = []
  const params: (string | number)[] = []
  if (!opts.includeInactive) where.push("p.status = 'active'")
  if (opts.brand_id) { where.push('p.brand_id = ?'); params.push(opts.brand_id) }
  const q = clean(opts.q)
  if (q) {
    where.push(`(p.style_no LIKE ? OR p.name LIKE ? OR b.name LIKE ?
      OR p.id IN (SELECT product_id FROM barcodes WHERE code = ? AND product_id IS NOT NULL)
      OR p.id IN (SELECT s.product_id FROM barcodes bc JOIN skus s ON s.id = bc.sku_id WHERE bc.code = ?))`)
    const like = `%${q}%`
    params.push(like, like, like, q, q)
  }
  const sql = `${PRODUCT_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.updated_at DESC, p.id DESC LIMIT 200`
  return db.prepare(sql).all(...params) as unknown as Product[]
}

export function getProduct(db: DatabaseSync, id: number): ProductDetail {
  const product = db.prepare(`${PRODUCT_SELECT} WHERE p.id = ?`).get(id) as unknown as Product | undefined
  if (!product) throw new HttpError(404, '商品不存在')
  const skus = db.prepare('SELECT id, product_id, color, size, cost_cents, sale_cents, status FROM skus WHERE product_id = ? ORDER BY color, id').all(id) as unknown as Sku[]
  const barcodes = db.prepare(`
    SELECT code, sku_id FROM barcodes
    WHERE product_id = ? OR sku_id IN (SELECT id FROM skus WHERE product_id = ?)
    ORDER BY created_at, code
  `).all(id, id) as unknown as { code: string; sku_id: number | null }[]
  return { ...product, skus, barcodes }
}

export interface ProductInput {
  brand_id: number
  name: string
  style_no?: string
  category?: string
  cost_cents?: number | null
  sale_cents?: number | null
  notes?: string
}

export function createProduct(db: DatabaseSync, input: ProductInput): ProductDetail {
  if (!db.prepare('SELECT 1 FROM brands WHERE id = ?').get(input.brand_id)) throw new HttpError(422, '品牌不存在')
  const now = nowIso()
  const r = db.prepare(`
    INSERT INTO products (brand_id, style_no, name, category, cost_cents, sale_cents, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(input.brand_id, clean(input.style_no), required(input.name, '商品名称'), clean(input.category),
    cents(input.cost_cents), cents(input.sale_cents), clean(input.notes), now, now)
  return getProduct(db, Number(r.lastInsertRowid))
}

export function updateProduct(db: DatabaseSync, id: number, patch: Partial<ProductInput> & { status?: ActiveStatus }): ProductDetail {
  const cur = getProduct(db, id)
  const brandId = patch.brand_id ?? cur.brand_id
  if (!db.prepare('SELECT 1 FROM brands WHERE id = ?').get(brandId)) throw new HttpError(422, '品牌不存在')
  db.prepare(`
    UPDATE products SET brand_id = ?, style_no = ?, name = ?, category = ?, cost_cents = ?, sale_cents = ?, notes = ?, status = ?, updated_at = ?
    WHERE id = ?
  `).run(
    brandId,
    patch.style_no !== undefined ? clean(patch.style_no) : cur.style_no,
    patch.name !== undefined ? required(patch.name, '商品名称') : cur.name,
    patch.category !== undefined ? clean(patch.category) : cur.category,
    patch.cost_cents !== undefined ? cents(patch.cost_cents) : cur.cost_cents,
    patch.sale_cents !== undefined ? cents(patch.sale_cents) : cur.sale_cents,
    patch.notes !== undefined ? clean(patch.notes) : cur.notes,
    patch.status ?? cur.status,
    nowIso(),
    id,
  )
  return getProduct(db, id)
}

export function deleteProduct(db: DatabaseSync, id: number): void {
  getProduct(db, id)
  const used = db.prepare('SELECT 1 FROM stock_movements m JOIN skus s ON s.id = m.sku_id WHERE s.product_id = ? LIMIT 1').get(id)
  if (used) throw new HttpError(409, '这个商品已有出入库记录，不能删除，只能停用')
  inTransaction(db, () => {
    db.prepare('DELETE FROM barcodes WHERE product_id = ? OR sku_id IN (SELECT id FROM skus WHERE product_id = ?)').run(id, id)
    db.prepare('DELETE FROM stock WHERE sku_id IN (SELECT id FROM skus WHERE product_id = ?)').run(id)
    db.prepare('DELETE FROM skus WHERE product_id = ?').run(id)
    db.prepare('DELETE FROM products WHERE id = ?').run(id)
  })
}

// ─── 颜色尺码 ─────────────────────────────────────────────────────────

function getSku(db: DatabaseSync, id: number): Sku {
  const sku = db.prepare('SELECT id, product_id, color, size, cost_cents, sale_cents, status FROM skus WHERE id = ?').get(id) as unknown as Sku | undefined
  if (!sku) throw new HttpError(404, '颜色尺码不存在')
  return sku
}

export function ensureSku(db: DatabaseSync, productId: number, color: string, size: string, prices: { cost_cents?: number | null; sale_cents?: number | null } = {}): Sku {
  const c = required(color, '颜色')
  const s = required(size, '尺码')
  if (!db.prepare('SELECT 1 FROM products WHERE id = ?').get(productId)) throw new HttpError(404, '商品不存在')
  const existing = db.prepare('SELECT id FROM skus WHERE product_id = ? AND color = ? AND size = ?').get(productId, c, s) as { id: number } | undefined
  if (existing) return getSku(db, existing.id)
  const r = db.prepare('INSERT INTO skus (product_id, color, size, cost_cents, sale_cents, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(productId, c, s, cents(prices.cost_cents), cents(prices.sale_cents), nowIso())
  return getSku(db, Number(r.lastInsertRowid))
}

export function updateSku(db: DatabaseSync, id: number, patch: { color?: string; size?: string; cost_cents?: number | null; sale_cents?: number | null; status?: ActiveStatus }): Sku {
  const cur = getSku(db, id)
  const color = patch.color !== undefined ? required(patch.color, '颜色') : cur.color
  const size = patch.size !== undefined ? required(patch.size, '尺码') : cur.size
  if (db.prepare('SELECT 1 FROM skus WHERE product_id = ? AND color = ? AND size = ? AND id <> ?').get(cur.product_id, color, size, id)) {
    throw new HttpError(409, '这个颜色尺码已经存在')
  }
  db.prepare('UPDATE skus SET color = ?, size = ?, cost_cents = ?, sale_cents = ?, status = ? WHERE id = ?').run(
    color, size,
    patch.cost_cents !== undefined ? cents(patch.cost_cents) : cur.cost_cents,
    patch.sale_cents !== undefined ? cents(patch.sale_cents) : cur.sale_cents,
    patch.status ?? cur.status,
    id,
  )
  return getSku(db, id)
}

export function deleteSku(db: DatabaseSync, id: number): void {
  getSku(db, id)
  if (db.prepare('SELECT 1 FROM stock_movements WHERE sku_id = ? LIMIT 1').get(id)) {
    throw new HttpError(409, '这个颜色尺码已有出入库记录，不能删除，只能停用')
  }
  inTransaction(db, () => {
    db.prepare('DELETE FROM barcodes WHERE sku_id = ?').run(id)
    db.prepare('DELETE FROM stock WHERE sku_id = ?').run(id)
    db.prepare('DELETE FROM skus WHERE id = ?').run(id)
  })
}

// ─── 条码 ─────────────────────────────────────────────────────────────

export function normalizeCode(raw: string): string {
  // 全角数字字母（中文输入法全角模式下扫码）转半角
  return String(raw ?? '').normalize('NFKC').trim()
}

export function addBarcode(db: DatabaseSync, raw: string, target: { sku_id: number } | { product_id: number }): void {
  const code = normalizeCode(raw)
  if (!code) throw new HttpError(422, '条码不能为空')
  if (db.prepare('SELECT 1 FROM barcodes WHERE code = ?').get(code)) throw new HttpError(409, '这个条码已经绑定了其他商品')
  if ('sku_id' in target) {
    getSku(db, target.sku_id)
    db.prepare('INSERT INTO barcodes (code, sku_id, created_at) VALUES (?, ?, ?)').run(code, target.sku_id, nowIso())
  } else {
    getProduct(db, target.product_id)
    db.prepare('INSERT INTO barcodes (code, product_id, created_at) VALUES (?, ?, ?)').run(code, target.product_id, nowIso())
  }
}

export function removeBarcode(db: DatabaseSync, raw: string): void {
  db.prepare('DELETE FROM barcodes WHERE code = ?').run(normalizeCode(raw))
}

export function getSkuView(db: DatabaseSync, skuId: number): SkuView {
  const row = db.prepare(`
    SELECT s.id, s.product_id, s.color, s.size, s.cost_cents, s.sale_cents, s.status,
      p.name AS product_name, p.style_no, b.name AS brand_name,
      COALESCE(s.sale_cents, p.sale_cents) AS price_cents
    FROM skus s JOIN products p ON p.id = s.product_id JOIN brands b ON b.id = p.brand_id
    WHERE s.id = ?
  `).get(skuId) as unknown as SkuView | undefined
  if (!row) throw new HttpError(404, '颜色尺码不存在')
  return row
}

export function resolveBarcode(db: DatabaseSync, raw: string): ScanResult {
  const code = normalizeCode(raw)
  const row = code ? db.prepare('SELECT sku_id, product_id FROM barcodes WHERE code = ?').get(code) as Row | undefined : undefined
  if (!row) return { type: 'unknown', code }
  if (row.sku_id !== null) return { type: 'sku', sku: getSkuView(db, Number(row.sku_id)) }
  return { type: 'product', product: getProduct(db, Number(row.product_id)) }
}

export function registerBarcode(db: DatabaseSync, input: RegisterInput): ScanResult {
  const code = normalizeCode(input.code)
  if (!code) throw new HttpError(422, '条码不能为空')
  const existing = resolveBarcode(db, code)
  if (existing.type !== 'unknown') return existing
  return inTransaction(db, () => {
    const brand = ensureBrand(db, input.brand_name)
    let productId: number
    // 同品牌下款号相同（没有款号时名称相同）视为同一个款，避免重复建款
    const styleNo = clean(input.style_no)
    const sameProduct = input.product_id ? undefined : (styleNo
      ? db.prepare("SELECT id FROM products WHERE brand_id = ? AND style_no = ? ORDER BY status = 'active' DESC, id LIMIT 1").get(brand.id, styleNo)
      : db.prepare("SELECT id FROM products WHERE brand_id = ? AND style_no = '' AND name = ? ORDER BY status = 'active' DESC, id LIMIT 1").get(brand.id, clean(input.product_name))
    ) as { id: number } | undefined
    if (input.product_id) {
      productId = getProduct(db, input.product_id).id
    } else if (sameProduct) {
      productId = sameProduct.id
    } else {
      productId = createProduct(db, {
        brand_id: brand.id,
        name: required(input.product_name, '商品名称'),
        style_no: input.style_no,
        cost_cents: input.cost_cents,
        sale_cents: input.sale_cents,
      }).id
    }
    const sku = ensureSku(db, productId, input.color, input.size,
      input.product_id || sameProduct ? { cost_cents: input.cost_cents, sale_cents: input.sale_cents } : {})
    if (input.whole_product) addBarcode(db, code, { product_id: productId })
    else addBarcode(db, code, { sku_id: sku.id })
    db.prepare('UPDATE products SET updated_at = ? WHERE id = ?').run(nowIso(), productId)
    return resolveBarcode(db, code)
  })
}
