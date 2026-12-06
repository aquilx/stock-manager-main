import type { DatabaseSync } from 'node:sqlite'
import { nowIso, todayStr } from './db'
import { HttpError } from './http'
import { getSkuView, inTransaction, requireActiveStore } from './catalog'
import {
  COMMON_SIZES, type Batch, type BatchDetail, type BatchItemInput, type BatchKind, type Product, type ProductStock,
  type StockCell, type TodaySummary,
} from '../shared/types'

type CommitKind = Exclude<BatchKind, 'adjust'>
export const MAX_QTY = 9999
const COMMIT_KINDS: CommitKind[] = ['in', 'opening', 'return', 'out']

const BATCH_SELECT = 'SELECT sb.*, st.name AS store_name FROM stock_batches sb JOIN stores st ON st.id = sb.store_id'

export function getBatch(db: DatabaseSync, id: number): BatchDetail {
  const batch = db.prepare(`${BATCH_SELECT} WHERE sb.id = ?`).get(id) as unknown as Batch | undefined
  if (!batch) throw new HttpError(404, '单据不存在')
  const moves = db.prepare('SELECT sku_id, qty, unit_price_cents FROM stock_movements WHERE batch_id = ? ORDER BY id').all(id) as
    { sku_id: number; qty: number; unit_price_cents: number | null }[]
  return { ...batch, items: moves.map((m) => ({ ...getSkuView(db, m.sku_id), qty: m.qty, unit_price_cents: m.unit_price_cents })) }
}

/** 在当前事务内写入一张单：movements 的 qty 为带符号变化量 */
function writeBatch(
  db: DatabaseSync,
  head: { store_id: number; kind: BatchKind; note?: string; client_token?: string | null; voids_batch_id?: number | null },
  moves: { sku_id: number; qty: number; unit_price_cents: number | null }[],
): number {
  const now = nowIso()
  const total = moves.reduce((sum, m) => sum + Math.abs(m.qty), 0)
  const r = db.prepare(`
    INSERT INTO stock_batches (store_id, kind, note, item_count, total_qty, client_token, voids_batch_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(head.store_id, head.kind, head.note ?? '', moves.length, total, head.client_token ?? null, head.voids_batch_id ?? null, now)
  const batchId = Number(r.lastInsertRowid)
  const insertMove = db.prepare('INSERT INTO stock_movements (batch_id, store_id, sku_id, kind, qty, unit_price_cents, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
  const upsert = db.prepare(`
    INSERT INTO stock (store_id, sku_id, qty) VALUES (?, ?, ?)
    ON CONFLICT(store_id, sku_id) DO UPDATE SET qty = qty + excluded.qty
  `)
  for (const m of moves) {
    insertMove.run(batchId, head.store_id, m.sku_id, head.kind, m.qty, m.unit_price_cents, now)
    upsert.run(head.store_id, m.sku_id, m.qty)
  }
  return batchId
}

export function commitBatch(
  db: DatabaseSync,
  input: { store_id: number; kind: CommitKind; items: BatchItemInput[]; note?: string; client_token?: string },
): BatchDetail {
  if (input.client_token) {
    const existing = db.prepare('SELECT id FROM stock_batches WHERE client_token = ?').get(input.client_token) as { id: number } | undefined
    if (existing) return getBatch(db, existing.id)
  }
  if (!COMMIT_KINDS.includes(input.kind)) throw new HttpError(422, '单据类型不正确')
  requireActiveStore(db, input.store_id)
  if (!input.items?.length) throw new HttpError(422, '清单是空的，请先扫码')
  const merged = new Map<number, { sku_id: number; qty: number; unit_price_cents: number | null }>()
  for (const item of input.items) {
    if (!Number.isInteger(item.qty) || item.qty <= 0 || item.qty > MAX_QTY) throw new HttpError(422, `数量必须是 1 到 ${MAX_QTY} 之间的整数`)
    if (!db.prepare('SELECT 1 FROM skus WHERE id = ?').get(item.sku_id)) throw new HttpError(422, '商品不存在')
    const cur = merged.get(item.sku_id)
    const price = item.unit_price_cents ?? null
    if (cur) {
      cur.qty += item.qty
      if (cur.unit_price_cents === null) cur.unit_price_cents = price
    } else {
      merged.set(item.sku_id, { sku_id: item.sku_id, qty: item.qty, unit_price_cents: price })
    }
  }
  const sign = input.kind === 'out' ? -1 : 1
  const moves = [...merged.values()].map((m) => ({ ...m, qty: m.qty * sign }))
  const id = inTransaction(db, () => writeBatch(db, { store_id: input.store_id, kind: input.kind, note: input.note, client_token: input.client_token }, moves))
  return getBatch(db, id)
}

export function voidBatch(db: DatabaseSync, id: number): BatchDetail {
  const batch = getBatch(db, id)
  if (batch.status === 'voided' || batch.voids_batch_id !== null) throw new HttpError(409, '这张单已经作废')
  inTransaction(db, () => {
    writeBatch(db, { store_id: batch.store_id, kind: batch.kind, note: `作废 #${batch.id}`, voids_batch_id: batch.id },
      batch.items.map((item) => ({ sku_id: item.id, qty: -item.qty, unit_price_cents: item.unit_price_cents })))
    db.prepare("UPDATE stock_batches SET status = 'voided' WHERE id = ?").run(batch.id)
  })
  return getBatch(db, id)
}

export function adjustStock(db: DatabaseSync, input: { store_id: number; sku_id: number; actual_qty: number }): BatchDetail | null {
  requireActiveStore(db, input.store_id)
  if (!Number.isInteger(input.actual_qty) || Math.abs(input.actual_qty) > 999999) throw new HttpError(422, '数量不正确')
  if (!db.prepare('SELECT 1 FROM skus WHERE id = ?').get(input.sku_id)) throw new HttpError(422, '商品不存在')
  const row = db.prepare('SELECT qty FROM stock WHERE store_id = ? AND sku_id = ?').get(input.store_id, input.sku_id) as { qty: number } | undefined
  const diff = input.actual_qty - (row?.qty ?? 0)
  if (diff === 0) return null
  const id = inTransaction(db, () => writeBatch(db, { store_id: input.store_id, kind: 'adjust' }, [{ sku_id: input.sku_id, qty: diff, unit_price_cents: null }]))
  return getBatch(db, id)
}

export function listBatches(
  db: DatabaseSync,
  opts: { store_id?: number; kind?: BatchKind; from?: string; to?: string; page?: number; pageSize?: number } = {},
): { items: Batch[]; total: number } {
  const where: string[] = []
  const params: (string | number)[] = []
  if (opts.store_id) { where.push('sb.store_id = ?'); params.push(opts.store_id) }
  if (opts.kind) { where.push('sb.kind = ?'); params.push(opts.kind) }
  if (opts.from) { where.push('substr(sb.created_at, 1, 10) >= ?'); params.push(opts.from) }
  if (opts.to) { where.push('substr(sb.created_at, 1, 10) <= ?'); params.push(opts.to) }
  const clause = where.length ? 'WHERE ' + where.join(' AND ') : ''
  const pageSize = Math.min(100, Math.max(1, opts.pageSize ?? 30))
  const page = Math.max(1, opts.page ?? 1)
  const total = (db.prepare(`SELECT COUNT(*) AS c FROM stock_batches sb ${clause}`).get(...params) as { c: number }).c
  const items = db.prepare(`${BATCH_SELECT} ${clause} ORDER BY sb.id DESC LIMIT ? OFFSET ?`).all(...params, pageSize, (page - 1) * pageSize) as unknown as Batch[]
  return { items, total }
}

function sizeOrder(a: string, b: string): number {
  const ia = COMMON_SIZES.indexOf(a)
  const ib = COMMON_SIZES.indexOf(b)
  if (ia >= 0 && ib >= 0) return ia - ib
  if (ia >= 0) return -1
  if (ib >= 0) return 1
  return a.localeCompare(b, 'zh-CN', { numeric: true })
}

export function queryStock(db: DatabaseSync, opts: { store_id?: number; q?: string } = {}): ProductStock[] {
  const params: (string | number)[] = []
  let filter = ''
  const q = (opts.q ?? '').trim()
  if (q) {
    filter = `AND (p.style_no LIKE ? OR p.name LIKE ? OR b.name LIKE ?
      OR p.id IN (SELECT product_id FROM barcodes WHERE code = ? AND product_id IS NOT NULL)
      OR p.id IN (SELECT s2.product_id FROM barcodes bc JOIN skus s2 ON s2.id = bc.sku_id WHERE bc.code = ?))`
    const like = `%${q}%`
    params.push(like, like, like, q, q)
  }
  const products = db.prepare(`
    SELECT p.*, b.name AS brand_name FROM products p JOIN brands b ON b.id = p.brand_id
    WHERE (p.status = 'active' OR EXISTS (SELECT 1 FROM stock k JOIN skus s ON s.id = k.sku_id WHERE s.product_id = p.id AND k.qty <> 0))
    ${filter}
    ORDER BY p.updated_at DESC, p.id DESC LIMIT 100
  `).all(...params) as unknown as Product[]

  const skuStmt = db.prepare('SELECT id, color, size, status, sale_cents FROM skus WHERE product_id = ? ORDER BY id')
  const qtyStmt = db.prepare('SELECT store_id, qty FROM stock WHERE sku_id = ?')
  const result: ProductStock[] = []
  for (const product of products) {
    const cells: StockCell[] = []
    for (const sku of skuStmt.all(product.id) as { id: number; color: string; size: string; status: 'active' | 'inactive'; sale_cents: number | null }[]) {
      const rows = qtyStmt.all(sku.id) as { store_id: number; qty: number }[]
      const cell: StockCell = { sku_id: sku.id, color: sku.color, size: sku.size, status: sku.status, qty: 0, sale_cents: sku.sale_cents }
      if (opts.store_id) {
        cell.qty = rows.find((r) => r.store_id === opts.store_id)?.qty ?? 0
      } else {
        cell.qty = rows.reduce((sum, r) => sum + r.qty, 0)
        cell.by_store = rows.map((r) => ({ store_id: r.store_id, qty: r.qty }))
      }
      if (sku.status !== 'active' && cell.qty === 0) continue
      cells.push(cell)
    }
    const colors = [...new Set(cells.map((c) => c.color))]
    const sizes = [...new Set(cells.map((c) => c.size))].sort(sizeOrder)
    result.push({ product, colors, sizes, cells, total: cells.reduce((sum, c) => sum + c.qty, 0) })
  }
  return result
}

export function skuStock(db: DatabaseSync, storeId: number, skuId: number): number {
  const row = db.prepare('SELECT qty FROM stock WHERE store_id = ? AND sku_id = ?').get(storeId, skuId) as { qty: number } | undefined
  return row?.qty ?? 0
}

export function todaySummary(db: DatabaseSync, storeId?: number): TodaySummary {
  const params: (string | number)[] = [todayStr()]
  let storeClause = ''
  if (storeId) { storeClause = 'AND store_id = ?'; params.push(storeId) }
  const rows = db.prepare(`
    SELECT kind, SUM(total_qty) AS qty FROM stock_batches
    WHERE substr(created_at, 1, 10) = ? AND status = 'done' AND voids_batch_id IS NULL ${storeClause}
    GROUP BY kind
  `).all(...params) as { kind: string; qty: number }[]
  const get = (k: string) => rows.find((r) => r.kind === k)?.qty ?? 0
  return { in: get('in'), out: get('out'), return: get('return') }
}
