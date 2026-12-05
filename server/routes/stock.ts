import { z } from 'zod'
import { db } from '../appdb'
import { queryInt, readJson, sendJson, validate, type Ctx, type Router } from '../http'
import { MAX_QTY, adjustStock, commitBatch, getBatch, listBatches, queryStock, skuStock, todaySummary, voidBatch } from '../stock'
import type { BatchKind } from '../../shared/types'

const KINDS = ['in', 'opening', 'return', 'out', 'adjust'] as const

const commitSchema = z.object({
  store_id: z.number().int(),
  kind: z.enum(['in', 'opening', 'return', 'out']),
  note: z.string().max(200).optional(),
  client_token: z.string().max(100).optional(),
  items: z.array(z.object({
    sku_id: z.number().int(),
    qty: z.number().int().positive().max(MAX_QTY, `单行数量不能超过 ${MAX_QTY}`),
    unit_price_cents: z.number().int().min(0).nullable().optional(),
  })).min(1, '清单是空的，请先扫码'),
})
const adjustSchema = z.object({
  store_id: z.number().int(),
  sku_id: z.number().int(),
  actual_qty: z.number().int(),
})

/** 空、"all" 或非数字表示全部门店 */
function storeParam(ctx: Ctx): number | undefined {
  const raw = ctx.url.searchParams.get('store_id')
  const n = Number(raw)
  return raw && raw !== 'all' && Number.isInteger(n) && n > 0 ? n : undefined
}

function dateParam(ctx: Ctx, key: string): string | undefined {
  const v = ctx.url.searchParams.get(key) ?? ''
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined
}

export function registerStockRoutes(router: Router): void {
  router.post('/api/batches', async (ctx) => {
    sendJson(ctx.res, commitBatch(db, validate(commitSchema, await readJson(ctx.req))), 201)
  })
  router.get('/api/batches', (ctx) => {
    const kind = ctx.url.searchParams.get('kind') as BatchKind | null
    sendJson(ctx.res, listBatches(db, {
      store_id: storeParam(ctx),
      kind: kind && (KINDS as readonly string[]).includes(kind) ? kind : undefined,
      from: dateParam(ctx, 'from'),
      to: dateParam(ctx, 'to'),
      page: queryInt(ctx.url, 'page', 1, 1),
      pageSize: queryInt(ctx.url, 'pageSize', 30, 1, 100),
    }))
  })
  router.get('/api/batches/:id', (ctx) => sendJson(ctx.res, getBatch(db, Number(ctx.params.id))))
  router.post('/api/batches/:id/void', (ctx) => sendJson(ctx.res, voidBatch(db, Number(ctx.params.id))))

  router.post('/api/stock/adjust', async (ctx) => {
    sendJson(ctx.res, adjustStock(db, validate(adjustSchema, await readJson(ctx.req))))
  })
  router.get('/api/stock', (ctx) => {
    sendJson(ctx.res, queryStock(db, { store_id: storeParam(ctx), q: ctx.url.searchParams.get('q') ?? '' }))
  })
  router.get('/api/stock/sku/:id', (ctx) => {
    const storeId = storeParam(ctx)
    if (!storeId) { sendJson(ctx.res, { error: '缺少门店' }, 422); return }
    sendJson(ctx.res, { qty: skuStock(db, storeId, Number(ctx.params.id)) })
  })
  router.get('/api/summary/today', (ctx) => sendJson(ctx.res, todaySummary(db, storeParam(ctx))))
}
