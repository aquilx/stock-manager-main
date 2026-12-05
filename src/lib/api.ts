import type {
  AppSettings, Batch, BatchDetail, BatchItemInput, BatchKind, Brand, Product, ProductDetail, ProductStock,
  RegisterInput, ScanResult, Sku, Store, TodaySummary,
} from '../../shared/types'

const BASE = '/api'

export class ApiError extends Error {
  status: number
  details?: unknown
  constructor(message: string, status: number, details?: unknown) {
    super(message)
    this.status = status
    this.details = details
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  if (init?.body) headers.set('Content-Type', 'application/json')
  let res: Response
  try {
    res = await fetch(BASE + path, { ...init, headers })
  } catch {
    throw new ApiError('连接不上服务，请确认主电脑已开机、黑色窗口没有关闭', 0)
  }
  if (!res.ok) {
    let body: { error?: string; details?: unknown } | null = null
    try { body = await res.json() } catch { /* ignore */ }
    throw new ApiError(body?.error || `请求失败（${res.status}）`, res.status, body?.details)
  }
  return res.json() as Promise<T>
}

function json(method: string, body?: unknown): RequestInit {
  return { method, body: body === undefined ? undefined : JSON.stringify(body) }
}

function qs(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') search.set(k, String(v))
  }
  const s = search.toString()
  return s ? `?${s}` : ''
}

type Price = { cost_cents?: number | null; sale_cents?: number | null }
export type ProductInput = Price & { brand_id?: number; brand_name?: string; name?: string; style_no?: string; category?: string; notes?: string; status?: 'active' | 'inactive' }
export type SkuInput = Price & { color?: string; size?: string; status?: 'active' | 'inactive' }

export const api = {
  stores: {
    list: (all = false) => request<Store[]>(`/stores${all ? '?all=1' : ''}`),
    create: (name: string) => request<Store>('/stores', json('POST', { name })),
    update: (id: number, patch: { name?: string; status?: 'active' | 'inactive' }) => request<Store>(`/stores/${id}`, json('PUT', patch)),
  },
  brands: {
    list: () => request<Brand[]>('/brands'),
  },
  products: {
    search: (params: { q?: string; brand_id?: number; all?: boolean } = {}) =>
      request<Product[]>(`/products${qs({ q: params.q, brand_id: params.brand_id, all: params.all ? 1 : undefined })}`),
    get: (id: number) => request<ProductDetail>(`/products/${id}`),
    create: (input: ProductInput) => request<ProductDetail>('/products', json('POST', input)),
    update: (id: number, patch: ProductInput) => request<ProductDetail>(`/products/${id}`, json('PUT', patch)),
    remove: (id: number) => request<{ ok: true }>(`/products/${id}`, json('DELETE')),
  },
  skus: {
    create: (productId: number, input: SkuInput) => request<Sku>(`/products/${productId}/skus`, json('POST', input)),
    update: (id: number, patch: SkuInput) => request<Sku>(`/skus/${id}`, json('PUT', patch)),
    remove: (id: number) => request<{ ok: true }>(`/skus/${id}`, json('DELETE')),
  },
  barcodes: {
    add: (code: string, target: { sku_id: number } | { product_id: number }) => request<ScanResult>('/barcodes', json('POST', { code, ...target })),
    remove: (code: string) => request<{ ok: true }>(`/barcodes/${encodeURIComponent(code)}`, json('DELETE')),
  },
  scan: {
    resolve: (code: string) => request<ScanResult>(`/scan/${encodeURIComponent(code)}`),
    register: (input: RegisterInput) => request<ScanResult>('/scan/register', json('POST', input)),
  },
  batches: {
    commit: (input: { store_id: number; kind: Exclude<BatchKind, 'adjust'>; items: BatchItemInput[]; note?: string; client_token?: string }) =>
      request<BatchDetail>('/batches', json('POST', input)),
    list: (params: { store_id?: number; kind?: BatchKind; from?: string; to?: string; page?: number }) =>
      request<{ items: Batch[]; total: number }>(`/batches${qs(params)}`),
    get: (id: number) => request<BatchDetail>(`/batches/${id}`),
    void: (id: number) => request<BatchDetail>(`/batches/${id}/void`, json('POST')),
  },
  stock: {
    query: (params: { store_id?: number; q?: string }) => request<ProductStock[]>(`/stock${qs(params)}`),
    sku: (skuId: number, storeId: number) => request<{ qty: number }>(`/stock/sku/${skuId}${qs({ store_id: storeId })}`),
    adjust: (input: { store_id: number; sku_id: number; actual_qty: number }) => request<BatchDetail | null>('/stock/adjust', json('POST', input)),
  },
  summary: {
    today: (storeId?: number) => request<TodaySummary>(`/summary/today${qs({ store_id: storeId })}`),
  },
  settings: {
    get: () => request<AppSettings>('/settings'),
    update: (patch: Partial<Pick<AppSettings, 'auto_backup_enabled' | 'auto_backup_retention'>>) => request<AppSettings>('/settings', json('PUT', patch)),
  },
  backup: {
    run: () => request<{ name: string; size: number; created_at: string }>('/backup/run', json('POST')),
    downloadUrl: `${BASE}/backup`,
  },
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error) return err.message
  return '操作失败，请重试'
}
