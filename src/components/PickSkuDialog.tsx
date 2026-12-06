import { useMemo, useState } from 'react'
import { COMMON_COLORS, COMMON_SIZES, type ProductDetail, type SkuView } from '../../shared/types'
import { api, errorMessage } from '../lib/api'
import { skuLabel, toSkuView } from '../lib/skuView'
import { Button, Input, Modal, cn } from './ui'

function Chips({ options, value, onChange }: { options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={o} type="button" onClick={() => onChange(o)}
          className={cn('min-w-14 rounded-xl border-2 px-3 py-2 text-lg font-medium',
            value === o ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300')}>
          {o}
        </button>
      ))}
    </div>
  )
}

export { Chips }

/** 整款条码或手动选择：点一下颜色尺码即可；入库时可新增颜色尺码 */
export function PickSkuDialog({ product, allowCreate, onPick, onCancel, onGrid }: {
  product: ProductDetail
  allowCreate: boolean
  onPick: (sku: SkuView) => void
  onCancel: () => void
  /** 入库时：改用颜色 × 尺码表一次录多个 */
  onGrid?: () => void
}) {
  const active = useMemo(() => product.skus.filter((s) => s.status === 'active'), [product])
  const colors = useMemo(() => [...new Set([...active.map((s) => s.color), ...COMMON_COLORS])], [active])
  const [color, setColor] = useState('')
  const [size, setSize] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function create() {
    setSaving(true)
    setError('')
    try {
      const sku = await api.skus.create(product.id, { color, size })
      onPick(toSkuView(product, sku))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open onClose={onCancel} title={`选择颜色尺码：${skuLabel({ ...product, product_name: product.name })}`} size="lg">
      <div className="space-y-5">
        {onGrid && (
          <button type="button" onClick={onGrid}
            className="w-full rounded-2xl border-2 border-dashed border-emerald-400 bg-emerald-50 px-4 py-3 text-xl font-bold text-emerald-700 hover:bg-emerald-100">
            一次录多个颜色尺码
          </button>
        )}
        {active.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {active.map((s) => (
              <button key={s.id} type="button" onClick={() => onPick(toSkuView(product, s))}
                className="rounded-2xl border-2 border-slate-200 bg-white px-3 py-4 text-xl font-bold text-slate-800 hover:border-brand-500 hover:bg-brand-50">
                {s.color} / {s.size}
              </button>
            ))}
          </div>
        ) : <p className="text-lg text-slate-500">这个款还没有颜色尺码{allowCreate ? '，请在下面新增' : ''}。</p>}

        {allowCreate && (
          <div className="space-y-3 rounded-2xl bg-slate-50 p-4">
            <p className="font-semibold text-slate-700">新增颜色尺码</p>
            <Chips options={colors} value={color} onChange={setColor} />
            <Input value={color} onChange={(e) => setColor(e.target.value)} placeholder="或输入颜色" />
            <Chips options={COMMON_SIZES} value={size} onChange={setSize} />
            <Input value={size} onChange={(e) => setSize(e.target.value)} placeholder="或输入尺码" />
            {error && <p className="text-rose-600">{error}</p>}
            <Button size="lg" loading={saving} disabled={!color.trim() || !size.trim()} onClick={create}>新增并选择</Button>
          </div>
        )}
      </div>
    </Modal>
  )
}
