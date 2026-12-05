import { useEffect, useMemo, useState } from 'react'
import { COMMON_COLORS, COMMON_SIZES, type Brand, type Product, type ProductDetail, type ScanResult } from '../../shared/types'
import { api, errorMessage } from '../lib/api'
import { yuanToCents } from '../lib/skuView'
import { Chips } from './PickSkuDialog'
import { Button, Checkbox, Field, Input, Modal, cn } from './ui'

const LAST_BRAND = 'clothing.lastBrand'
const LAST_PRODUCT = 'clothing.lastProductId'

/** 入库时扫到陌生条码：极简建档。品牌、款默认上一次，因为一批货常是同一款不同颜色尺码 */
export function RegisterDialog({ code, onDone, onCancel }: {
  code: string
  onDone: (result: ScanResult) => void
  onCancel: () => void
}) {
  const [brands, setBrands] = useState<Brand[]>([])
  const [brandName, setBrandName] = useState(() => localStorage.getItem(LAST_BRAND) ?? '')
  const [products, setProducts] = useState<Product[]>([])
  const [productId, setProductId] = useState<number | null>(() => Number(localStorage.getItem(LAST_PRODUCT)) || null)
  const [detail, setDetail] = useState<ProductDetail | null>(null)
  const [newName, setNewName] = useState('')
  const [styleNo, setStyleNo] = useState('')
  const [color, setColor] = useState('')
  const [size, setSize] = useState('')
  const [cost, setCost] = useState('')
  const [sale, setSale] = useState('')
  const [wholeProduct, setWholeProduct] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { void api.brands.list().then(setBrands).catch(() => {}) }, [])

  const brand = brands.find((b) => b.name === brandName.trim())
  useEffect(() => {
    if (!brand) { setProducts([]); return }
    void api.products.search({ brand_id: brand.id }).then((list) => setProducts(list.slice(0, 12))).catch(() => {})
  }, [brand?.id])

  const selected = products.find((p) => p.id === productId) ?? null
  useEffect(() => {
    if (!selected) { setDetail(null); return }
    void api.products.get(selected.id).then(setDetail).catch(() => setDetail(null))
  }, [selected?.id])

  const colorOptions = useMemo(
    () => [...new Set([...(detail?.skus.map((s) => s.color) ?? []), ...COMMON_COLORS])],
    [detail],
  )

  const ready = brandName.trim() && (selected || newName.trim()) && color.trim() && size.trim()

  async function submit() {
    setSaving(true)
    setError('')
    try {
      const result = await api.scan.register({
        code,
        brand_name: brandName.trim(),
        product_id: selected?.id,
        product_name: selected ? undefined : newName.trim(),
        style_no: selected ? undefined : styleNo.trim(),
        color: color.trim(),
        size: size.trim(),
        cost_cents: yuanToCents(cost),
        sale_cents: yuanToCents(sale),
        whole_product: wholeProduct,
      })
      localStorage.setItem(LAST_BRAND, brandName.trim())
      const pid = result.type === 'sku' ? result.sku.product_id : result.type === 'product' ? result.product.id : null
      if (pid) localStorage.setItem(LAST_PRODUCT, String(pid))
      onDone(result)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={onCancel}
      size="lg"
      title={`新条码：${code}`}
      description="第一次扫到这个条码，请填一下它是什么衣服。以后再扫就能直接认出来。"
      footer={<>
        <Button variant="secondary" size="lg" onClick={onCancel}>不录了</Button>
        <Button size="lg" className="px-8 text-base" loading={saving} disabled={!ready} onClick={submit}>确定</Button>
      </>}
    >
      <div className="space-y-5">
        <Field label="1. 品牌" required>
          <Input list="brand-options" className="h-12 text-lg" value={brandName} onChange={(e) => { setBrandName(e.target.value); setProductId(null) }} placeholder="选择或输入品牌" />
          <datalist id="brand-options">{brands.map((b) => <option key={b.id} value={b.name} />)}</datalist>
        </Field>

        <div>
          <span className="label-base">2. 款式 <span className="text-rose-500">*</span></span>
          <div className="flex flex-wrap gap-2">
            {products.map((p) => (
              <button key={p.id} type="button" onClick={() => setProductId(p.id)}
                className={cn('rounded-xl border-2 px-3 py-2 text-left text-base',
                  productId === p.id ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white hover:border-brand-300')}>
                {p.name}{p.style_no ? `（${p.style_no}）` : ''}
              </button>
            ))}
            <button type="button" onClick={() => setProductId(null)}
              className={cn('rounded-xl border-2 border-dashed px-3 py-2 text-base',
                !selected ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-slate-300 text-slate-500')}>
              + 新款
            </button>
          </div>
          {!selected && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Input className="h-12 text-lg" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="名称，如：男士牛仔裤（必填）" />
              <Input className="h-12 text-lg" value={styleNo} onChange={(e) => setStyleNo(e.target.value)} placeholder="款号（可不填）" />
            </div>
          )}
        </div>

        <div>
          <span className="label-base">3. 颜色 <span className="text-rose-500">*</span></span>
          <Chips options={colorOptions} value={color} onChange={setColor} />
          <Input className="mt-2" value={color} onChange={(e) => setColor(e.target.value)} placeholder="没有合适的？直接输入颜色" />
        </div>

        <div>
          <span className="label-base">4. 尺码 <span className="text-rose-500">*</span></span>
          <Chips options={COMMON_SIZES} value={size} onChange={setSize} />
          <Input className="mt-2" value={size} onChange={(e) => setSize(e.target.value)} placeholder="没有合适的？直接输入尺码" />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="进价（元，可不填）"><Input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} /></Field>
          <Field label="售价（元，可不填）"><Input inputMode="decimal" value={sale} onChange={(e) => setSale(e.target.value)} /></Field>
        </div>

        <Checkbox checked={wholeProduct} onChange={setWholeProduct} label="这个条码不分颜色尺码（整款共用一个码）" />

        {error && <p className="text-lg text-rose-600">{error}</p>}
      </div>
    </Modal>
  )
}
