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

export const COMMON_COLORS = ['黑色', '白色', '灰色', '蓝色', '藏青', '红色', '粉色', '黄色', '绿色', '卡其', '米色', '咖啡', '紫色', '花色']
