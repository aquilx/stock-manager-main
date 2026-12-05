import type { ProductDetail, Sku, SkuView } from '../../shared/types'

export function toSkuView(product: ProductDetail, sku: Sku): SkuView {
  return {
    ...sku,
    product_name: product.name,
    style_no: product.style_no,
    brand_name: product.brand_name,
    price_cents: sku.sale_cents ?? product.sale_cents,
  }
}

export function skuLabel(s: Pick<SkuView, 'brand_name' | 'product_name' | 'style_no'>): string {
  return `${s.brand_name} ${s.product_name}${s.style_no ? `（${s.style_no}）` : ''}`
}

/** "12.5" → 1250；空白返回 null（价格不强制） */
export function yuanToCents(value: string): number | null {
  const v = value.trim()
  if (!v) return null
  const n = Number.parseFloat(v)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null
}

export function centsToYuan(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return ''
  const v = cents / 100
  return Number.isInteger(v) ? String(v) : v.toFixed(2)
}
