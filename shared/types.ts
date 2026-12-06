// 服装库存管家 · 前后端共享类型

export type ActiveStatus = 'active' | 'inactive'

export interface Store {
  id: number
  name: string
  status: ActiveStatus
  created_at: string
}

export interface Brand {
  id: number
  name: string
}

export interface Sku {
  id: number
  product_id: number
  color: string
  size: string
  cost_cents: number | null
  sale_cents: number | null
  status: ActiveStatus
}

export interface Product {
  id: number
  brand_id: number
  brand_name: string
  style_no: string
  name: string
  category: string
  cost_cents: number | null
  sale_cents: number | null
  notes: string
  status: ActiveStatus
  sku_count?: number
}

export interface BarcodeRef {
  code: string
  sku_id: number | null
}

export type ProductDetail = Product & { skus: Sku[]; barcodes: BarcodeRef[] }

export type SkuView = Sku & {
  product_name: string
  style_no: string
  brand_name: string
  /** 实际售价：SKU 售价优先，其次款的默认售价 */
  price_cents: number | null
}

export type ScanResult =
  | { type: 'sku'; sku: SkuView }
  | { type: 'product'; product: ProductDetail }
  | { type: 'unknown'; code: string }

export interface RegisterInput {
  code: string
  brand_name: string
  product_id?: number
  product_name?: string
  style_no?: string
  color: string
  size: string
  cost_cents?: number | null
  sale_cents?: number | null
  whole_product: boolean
}

export type BatchKind = 'in' | 'opening' | 'return' | 'out' | 'adjust'

export const BATCH_KIND_LABEL: Record<BatchKind, string> = {
  in: '进货入库',
  opening: '期初入库',
  return: '退货入库',
  out: '出库',
  adjust: '盘点调整',
}

export const COMMON_SIZES = ['S', 'M', 'L', 'XL', 'XXL', 'XXXL', '均码', '26', '27', '28', '29', '30', '31', '32', '33', '34', '35', '36']

/** 尺码排序：常用尺码按 COMMON_SIZES 顺序，其他尺码排在后面（数字按大小） */
export function compareSizes(a: string, b: string): number {
  const ia = COMMON_SIZES.indexOf(a)
  const ib = COMMON_SIZES.indexOf(b)
  if (ia >= 0 && ib >= 0) return ia - ib
  if (ia >= 0) return -1
  if (ib >= 0) return 1
  return a.localeCompare(b, 'zh-CN', { numeric: true })
}

export const COMMON_COLORS = ['黑色', '白色', '灰色', '蓝色', '藏青', '红色', '粉色', '黄色', '绿色', '卡其', '米色', '咖啡', '紫色', '花色']

export interface BatchItemInput {
  sku_id: number
  qty: number
  unit_price_cents?: number | null
}

export interface Batch {
  id: number
  store_id: number
  store_name: string
  kind: BatchKind
  note: string
  item_count: number
  total_qty: number
  status: 'done' | 'voided'
  voids_batch_id: number | null
  created_at: string
}

/** items[].qty 为带符号的库存变化量（出库为负） */
export type BatchDetail = Batch & { items: (SkuView & { qty: number; unit_price_cents: number | null })[] }

export interface StockCell {
  sku_id: number
  color: string
  size: string
  status: ActiveStatus
  qty: number
  /** SKU 自己的售价（可空，空时用款的默认售价） */
  sale_cents: number | null
  by_store?: { store_id: number; qty: number }[]
}

export interface ProductStock {
  product: Product
  colors: string[]
  sizes: string[]
  cells: StockCell[]
  total: number
}

export interface TodaySummary {
  in: number
  out: number
  return: number
}

export interface AppSettings {
  auto_backup_enabled: boolean
  auto_backup_retention: number
  last_auto_backup_at: string
  backup_dir: string
}
