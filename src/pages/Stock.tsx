import { useState } from 'react'
import { Search } from 'lucide-react'
import type { ProductStock, StockCell } from '../../shared/types'
import { api, errorMessage } from '../lib/api'
import { useApi, useDocTitle } from '../lib/hooks'
import { useCurrentStore } from '../lib/store'
import { normalizeScan } from '../lib/scanDetector'
import { useFeedback } from '../lib/feedback'
import { StockGrid } from '../components/StockGrid'
import { Button, EmptyState, ErrorBlock, Input, LoadingBlock, Modal, cn } from '../components/ui'

type Editing = { product: ProductStock; cell: StockCell }
/** 与服务端 queryStock 的 LIMIT 一致 */
const STOCK_LIMIT = 100

export default function Stock() {
  useDocTitle('查库存')
  const { store, stores } = useCurrentStore()
  const { toast } = useFeedback()
  const [scope, setScope] = useState<'current' | 'all'>('current')
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const storeId = scope === 'current' ? store!.id : undefined
  const { data, loading, error, reload } = useApi(() => api.stock.query({ store_id: storeId, q }), [storeId, q])

  const [editing, setEditing] = useState<Editing | null>(null)
  const [actual, setActual] = useState('')
  const [saving, setSaving] = useState(false)
  const [breakdown, setBreakdown] = useState<Editing | null>(null)

  const storeName = (id: number) => stores.find((s) => s.id === id)?.name ?? '已停用门店'

  async function saveAdjust() {
    if (!editing) return
    const n = Number(actual)
    if (!Number.isInteger(n)) return
    setSaving(true)
    try {
      const batch = await api.stock.adjust({ store_id: store!.id, sku_id: editing.cell.sku_id, actual_qty: n })
      toast(batch ? `已改为 ${n} 件（盘点调整 #${batch.id}）` : '数量没有变化')
      setEditing(null)
      reload()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-3xl font-bold text-slate-900">查库存</h1>
        <div className="flex rounded-xl bg-white p-1 shadow-sm">
          {(['current', 'all'] as const).map((s) => (
            <button key={s} type="button" onClick={() => setScope(s)}
              className={cn('rounded-lg px-4 py-2 text-lg font-medium', scope === s ? 'bg-brand-600 text-white' : 'text-slate-600')}>
              {s === 'current' ? store!.name : '全部门店'}
            </button>
          ))}
        </div>
      </div>
      <form className="flex gap-2" onSubmit={(e) => {
        e.preventDefault()
        setQ(normalizeScan(text))
        // 选中已输入的内容：下一次扫码会直接替换，而不是接在后面
        e.currentTarget.querySelector('input')?.select()
      }}>
        <Input className="h-14 text-xl" value={text} onChange={(e) => setText(e.target.value)} placeholder="输入款号、名称、品牌，或直接扫条码" autoFocus />
        <Button type="submit" className="h-14 px-6 text-lg"><Search size={20} /> 搜索</Button>
      </form>
      {scope === 'current'
        ? <p className="text-slate-500">点数字可以改成实际数量（盘点）。</p>
        : <p className="text-slate-500">全部门店的合计数量，不能在这里修改；点数字可看各店分别有多少。</p>}

      {loading && !data ? <LoadingBlock /> : error ? <ErrorBlock message={error} onRetry={reload} /> : !data?.length ? (
        <EmptyState title={q ? '没有找到商品' : '还没有商品'} description={q ? '换个关键词试试' : '先去「扫码入库」录入商品吧'} />
      ) : (
        <div className="space-y-4">
          {data.length >= STOCK_LIMIT && (
            <div className="rounded-xl bg-amber-50 px-4 py-3 text-lg text-amber-800">只显示前 {STOCK_LIMIT} 款（最近有变动的），找不到请在上面搜索款号或名称。</div>
          )}
          {data.map((ps) => (
            <StockGrid key={ps.product.id} data={ps} storeName={storeName}
              onCellClick={(cell) => {
                if (scope === 'all') { setBreakdown({ product: ps, cell }); return }
                setActual(String(cell.qty))
                setEditing({ product: ps, cell })
              }} />
          ))}
        </div>
      )}

      {editing && (
        <Modal open onClose={() => setEditing(null)} title="盘点：改成实际数量"
          description={`${editing.product.product.name} ${editing.cell.color} / ${editing.cell.size}（${store!.name}），系统现在是 ${editing.cell.qty} 件`}
          footer={<>
            <Button variant="secondary" size="lg" onClick={() => setEditing(null)}>取消</Button>
            <Button size="lg" loading={saving} disabled={!Number.isInteger(Number(actual)) || actual.trim() === ''} onClick={saveAdjust}>确认改为 {actual} 件</Button>
          </>}>
          <Input type="number" className="h-16 text-3xl font-bold" value={actual} onChange={(e) => setActual(e.target.value)} autoFocus
            onKeyDown={(e) => { if (e.key === 'Enter') void saveAdjust() }} />
        </Modal>
      )}
      {breakdown && (
        <Modal open onClose={() => setBreakdown(null)} title={`${breakdown.product.product.name} ${breakdown.cell.color} / ${breakdown.cell.size}`}>
          <div className="space-y-2 text-xl">
            {(breakdown.cell.by_store ?? []).map((b) => (
              <div key={b.store_id} className="flex justify-between rounded-xl bg-slate-50 px-4 py-3">
                <span>{storeName(b.store_id)}</span><b className={cn(b.qty < 0 && 'text-rose-600')}>{b.qty} 件</b>
              </div>
            ))}
            {!breakdown.cell.by_store?.length && <p className="text-slate-400">各门店都没有记录</p>}
          </div>
        </Modal>
      )}
    </div>
  )
}
