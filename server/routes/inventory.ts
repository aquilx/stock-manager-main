import { z } from 'zod'
import { db } from '../appdb'
import { readJson, sendJson, validate, type Ctx, type Router } from '../http'
import {
  addBarcode, createProduct, createStore, deleteProduct, deleteSku, ensureBrand, ensureSku, getProduct, listBrands,
  listStores, registerBarcode, removeBarcode, resolveBarcode, searchProducts, updateProduct, updateSku, updateStore,
} from '../catalog'

const price = z.number().int().min(0).nullable().optional()
const status = z.enum(['active', 'inactive']).optional()
const id = (ctx: Ctx) => Number(ctx.params.id)

const storeSchema = z.object({ name: z.string().optional(), status })
const productSchema = z.object({
  brand_id: z.number().int().optional(),
  brand_name: z.string().optional(),
  name: z.string().optional(),
  style_no: z.string().optional(),
  category: z.string().optional(),
  cost_cents: price,
  sale_cents: price,
  notes: z.string().optional(),
  status,
})
const skuSchema = z.object({
  color: z.string().optional(),
  size: z.string().optional(),
  cost_cents: price,
  sale_cents: price,
  status,
})
const barcodeSchema = z.object({
  code: z.string(),
  sku_id: z.number().int().optional(),
  product_id: z.number().int().optional(),
}).refine((b) => (b.sku_id === undefined) !== (b.product_id === undefined), { message: '条码只能绑定颜色尺码或整款之一' })
const registerSchema = z.object({
  code: z.string(),
  brand_name: z.string(),
  product_id: z.number().int().optional(),
  product_name: z.string().optional(),
  style_no: z.string().optional(),
  color: z.string(),
  size: z.string(),
  cost_cents: price,
  sale_cents: price,
  whole_product: z.boolean(),
})

export function registerInventoryRoutes(router: Router): void {
  router.get('/api/stores', (ctx) => sendJson(ctx.res, listStores(db, ctx.url.searchParams.get('all') === '1')))
  router.post('/api/stores', async (ctx) => {
    const b = validate(storeSchema, await readJson(ctx.req))
    sendJson(ctx.res, createStore(db, b.name ?? ''), 201)
  })
  router.put('/api/stores/:id', async (ctx) => {
    sendJson(ctx.res, updateStore(db, id(ctx), validate(storeSchema, await readJson(ctx.req))))
  })

  router.get('/api/brands', (ctx) => sendJson(ctx.res, listBrands(db)))

  router.get('/api/products', (ctx) => {
    const p = ctx.url.searchParams
    sendJson(ctx.res, searchProducts(db, {
      q: p.get('q') ?? '',
      brand_id: Number(p.get('brand_id')) || undefined,
      includeInactive: p.get('all') === '1',
    }))
  })
  router.get('/api/products/:id', (ctx) => sendJson(ctx.res, getProduct(db, id(ctx))))
  router.post('/api/products', async (ctx) => {
    const b = validate(productSchema, await readJson(ctx.req))
    const brandId = b.brand_id ?? ensureBrand(db, b.brand_name ?? '').id
    sendJson(ctx.res, createProduct(db, { ...b, brand_id: brandId, name: b.name ?? '' }), 201)
  })
  router.put('/api/products/:id', async (ctx) => {
    const b = validate(productSchema, await readJson(ctx.req))
    const brandId = b.brand_id ?? (b.brand_name ? ensureBrand(db, b.brand_name).id : undefined)
    sendJson(ctx.res, updateProduct(db, id(ctx), { ...b, brand_id: brandId }))
  })
  router.delete('/api/products/:id', (ctx) => {
    deleteProduct(db, id(ctx))
    sendJson(ctx.res, { ok: true })
  })

  router.post('/api/products/:id/skus', async (ctx) => {
    const b = validate(skuSchema, await readJson(ctx.req))
    sendJson(ctx.res, ensureSku(db, id(ctx), b.color ?? '', b.size ?? '', b), 201)
  })
  router.put('/api/skus/:id', async (ctx) => {
    sendJson(ctx.res, updateSku(db, id(ctx), validate(skuSchema, await readJson(ctx.req))))
  })
  router.delete('/api/skus/:id', (ctx) => {
    deleteSku(db, id(ctx))
    sendJson(ctx.res, { ok: true })
  })

  router.post('/api/barcodes', async (ctx) => {
    const b = validate(barcodeSchema, await readJson(ctx.req))
    addBarcode(db, b.code, b.sku_id !== undefined ? { sku_id: b.sku_id } : { product_id: b.product_id! })
    sendJson(ctx.res, resolveBarcode(db, b.code), 201)
  })
  router.delete('/api/barcodes/:code', (ctx) => {
    removeBarcode(db, ctx.params.code)
    sendJson(ctx.res, { ok: true })
  })

  router.get('/api/scan/:code', (ctx) => sendJson(ctx.res, resolveBarcode(db, ctx.params.code)))
  router.post('/api/scan/register', async (ctx) => {
    sendJson(ctx.res, registerBarcode(db, validate(registerSchema, await readJson(ctx.req))))
  })
}
