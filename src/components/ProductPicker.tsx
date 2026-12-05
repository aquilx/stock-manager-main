import { useEffect, useState } from 'react'
import type { Product, ProductDetail, SkuView } from '../../shared/types'
import { api, errorMessage } from '../lib/api'
import { useDebounced } from '../lib/hooks'
import { PickSkuDialog } from './PickSkuDialog'
import { Button, Input, Modal } from './ui'

/** 没有条码的衣服：搜款 → 点颜色尺码；入库时可新建款 */
export function ProductPicker({ allowCreate, onPick, onClose }: {
  allowCreate: boolean
  onPick: (sku: SkuView) => void
  onClose: () => void
}) {
  const [q, setQ] = useState('')
  const debounced = useDebounced(q, 250)
  const [list, setList] = useState<Product[]>([])
  const [detail, setDetail] = useState<ProductDetail | null>(null)
  const [creating, setCreating] = useState(false)
  const [brandName, setBrandName] = useState(() => localStorage.getItem('clothing.lastBrand') ?? '')
  const [name, setName] = useState('')
  const [styleNo, setStyleNo] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    void api.products.search({ q: debounced }).then((r) => setList(r.slice(0, 30))).catch((err) => setError(errorMessage(err)))
  }, [debounced])

  async function open(id: number) {
    try { setDetail(await api.products.get(id)) } catch (err) { setError(errorMessage(err)) }
  }

  async function create() {
    setSaving(true)
    setError('')
    try {
      const p = await api.products.create({ brand_name: brandName.trim(), name: name.trim(), style_no: styleNo.trim() })
      localStorage.setItem('clothing.lastBrand', brandName.trim())
      setDetail(p)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  if (detail) {
    return <PickSkuDialog product={detail} allowCreate={allowCreate} onPick={onPick} onCancel={() => setDetail(null)} />
  }

  return (
    <Modal open onClose={onClose} title="手动选商品" size="lg">
      <div className="space-y-4">
        <Input autoFocus className="h-12 text-lg" value={q} onChange={(e) => setQ(e.target.value)} placeholder="输入款号、名称或品牌搜索" />
        <div className="max-h-[45vh] space-y-2 overflow-y-auto">
          {list.map((p) => (
            <button key={p.id} type="button" onClick={() => void open(p.id)}
              className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-lg hover:border-brand-400 hover:bg-brand-50">
              <span><span className="text-slate-500">{p.brand_name}</span> {p.name}</span>
              <span className="text-slate-400">{p.style_no}</span>
            </button>
          ))}
          {!list.length && <p className="py-6 text-center text-slate-400">没有找到商品</p>}
        </div>
        {allowCreate && (creating ? (
          <div className="space-y-3 rounded-2xl bg-slate-50 p-4">
            <p className="font-semibold text-slate-700">新建款</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Input value={brandName} onChange={(e) => setBrandName(e.target.value)} placeholder="品牌（必填）" />
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="名称（必填）" />
              <Input value={styleNo} onChange={(e) => setStyleNo(e.target.value)} placeholder="款号（可不填）" />
            </div>
            <Button size="lg" loading={saving} disabled={!brandName.trim() || !name.trim()} onClick={create}>下一步：选颜色尺码</Button>
          </div>
        ) : (
          <Button variant="secondary" size="lg" onClick={() => setCreating(true)}>+ 找不到？新建款</Button>
        ))}
        {error && <p className="text-rose-600">{error}</p>}
      </div>
    </Modal>
  )
}
