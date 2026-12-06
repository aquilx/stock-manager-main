import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { COMMON_COLORS, COMMON_SIZES, type ProductDetail, type SkuView } from '../../shared/types'
import { api, errorMessage } from '../lib/api'
import { useFeedback } from '../lib/feedback'
import { cellKey, compareSizes, gridItems } from '../lib/sizeGrid'
import { skuLabel, toSkuView } from '../lib/skuView'
import { Button, Input, Modal, cn } from './ui'

export interface GridLine { sku: SkuView; qty: number }

/**
 * 一次录入一款衣服的多个颜色、多个尺码和数量（颜色一行、尺码一列，格子里填件数）。
 * 没有的颜色尺码可以直接加；点「加入入库清单」时才新建颜色尺码，再一起加入清单。
 */
export function SizeGridDialog({ product, onDone, onCancel }: {
  product: ProductDetail
  onDone: (lines: GridLine[]) => void
  onCancel: () => void
}) {
  const { confirm } = useFeedback()
  const active = useMemo(() => product.skus.filter((s) => s.status === 'active'), [product])
  const [colors, setColors] = useState(() => [...new Set(active.map((s) => s.color))])
  const [sizes, setSizes] = useState(() => [...new Set(active.map((s) => s.size))].sort(compareSizes))
  const [qty, setQty] = useState<Record<string, string>>({})
  const [newColor, setNewColor] = useState('')
  const [newSize, setNewSize] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const { items, total, invalid } = gridItems(colors, sizes, qty)
  const exists = (color: string, size: string) => active.some((s) => s.color === color && s.size === size)

  function addColor(raw: string) {
    const c = raw.trim()
    if (c && !colors.includes(c)) setColors([...colors, c])
    setNewColor('')
  }
  function addSize(raw: string) {
    const s = raw.trim()
    if (s && !sizes.includes(s)) setSizes([...sizes, s].sort(compareSizes))
    setNewSize('')
  }

  async function close() {
    if (Object.values(qty).some((v) => v.trim()) && !(await confirm({ title: '不录了吗？', message: '表里填的数量不会保存。', confirmText: '不录了', danger: true }))) return
    onCancel()
  }

  async function submit() {
    setError('')
    if (invalid.length) { setError(`这些格子的数量不对（要填 1–9999 的整数）：${invalid.join('、')}`); return }
    if (!items.length) { setError('请至少在一个格子里填数量'); return }
    setSaving(true)
    try {
      const lines: GridLine[] = []
      for (const it of items) {
        const sku = active.find((s) => s.color === it.color && s.size === it.size)
          ?? await api.skus.create(product.id, { color: it.color, size: it.size })
        if (sku.status !== 'active') throw new Error(`${it.color} / ${it.size} 已停用，请先在「商品资料」里启用`)
        lines.push({ sku: toSkuView(product, sku), qty: it.qty })
      }
      onDone(lines)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const colorChoices = COMMON_COLORS.filter((c) => !colors.includes(c))
  const sizeChoices = COMMON_SIZES.filter((s) => !sizes.includes(s))

  return (
    <Modal open onClose={() => void close()} size="xl"
      title={`多颜色尺码一起录：${skuLabel({ ...product, product_name: product.name })}`}
      description="颜色一行、尺码一列，在格子里填进了几件；不用的格子空着就行"
      footer={(
        <>
          <span className="mr-auto text-xl text-slate-700">共 <b data-testid="grid-total">{total}</b> 件</span>
          <Button variant="ghost" size="lg" onClick={() => void close()}>取消</Button>
          <Button size="lg" loading={saving} disabled={!colors.length || !sizes.length} onClick={submit}>加入入库清单</Button>
        </>
      )}>
      <div className="space-y-5">
        {colors.length > 0 && sizes.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="text-lg">
              <thead>
                <tr className="text-slate-500">
                  <th className="px-3 py-2" />
                  {sizes.map((s) => <th key={s} className="min-w-20 px-2 py-2 text-center font-semibold">{s}</th>)}
                </tr>
              </thead>
              <tbody>
                {colors.map((c) => (
                  <tr key={c} className="border-t border-slate-100">
                    <td className="whitespace-nowrap px-3 py-2 font-semibold text-slate-700">{c}</td>
                    {sizes.map((s) => {
                      const k = cellKey(c, s)
                      return (
                        <td key={s} className="px-1 py-1">
                          <input inputMode="numeric" aria-label={`${c} ${s} 数量`} value={qty[k] ?? ''}
                            onChange={(e) => setQty({ ...qty, [k]: e.target.value })}
                            placeholder={exists(c, s) ? '' : '新'}
                            className={cn('w-20 rounded-lg border px-2 py-2 text-center text-xl font-bold placeholder:text-sm placeholder:font-normal placeholder:text-slate-300',
                              invalid.includes(`${c} / ${s}`) ? 'border-rose-400 bg-rose-50' : 'border-slate-200')} />
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="rounded-xl bg-amber-50 px-4 py-3 text-lg text-amber-800">先在下面加上颜色和尺码，表格就会出来。</p>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2 rounded-2xl bg-slate-50 p-4">
            <p className="font-semibold text-slate-700">加颜色</p>
            <div className="flex flex-wrap gap-2">
              {colorChoices.map((c) => (
                <button key={c} type="button" onClick={() => addColor(c)}
                  className="rounded-xl border-2 border-slate-200 bg-white px-3 py-1.5 text-base hover:border-brand-300">+ {c}</button>
              ))}
            </div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); addColor(newColor) }}>
              <Input value={newColor} onChange={(e) => setNewColor(e.target.value)} placeholder="其他颜色，输入后点添加" />
              <Button type="submit" variant="secondary" disabled={!newColor.trim()}><Plus size={16} />添加</Button>
            </form>
          </div>
          <div className="space-y-2 rounded-2xl bg-slate-50 p-4">
            <p className="font-semibold text-slate-700">加尺码</p>
            <div className="flex flex-wrap gap-2">
              {sizeChoices.map((s) => (
                <button key={s} type="button" onClick={() => addSize(s)}
                  className="rounded-xl border-2 border-slate-200 bg-white px-3 py-1.5 text-base hover:border-brand-300">+ {s}</button>
              ))}
            </div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); addSize(newSize) }}>
              <Input value={newSize} onChange={(e) => setNewSize(e.target.value)} placeholder="其他尺码，输入后点添加" />
              <Button type="submit" variant="secondary" disabled={!newSize.trim()}><Plus size={16} />添加</Button>
            </form>
          </div>
        </div>
        {error && <p className="text-lg font-semibold text-rose-600">{error}</p>}
      </div>
    </Modal>
  )
}
