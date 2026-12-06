import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ClipboardList, PackageMinus, PackagePlus, Search, Settings, Shirt } from 'lucide-react'
import type { ProductStock, StockCell } from '../../shared/types'
import { api } from '../lib/api'
import { useApi, useDocTitle } from '../lib/hooks'
import { useCurrentStore } from '../lib/store'
import { normalizeScan } from '../lib/scanDetector'
import { loadScanList, saveScanList, scanListKey, scanListReducer } from '../lib/scanList'
import { cellToSkuView } from '../lib/skuView'
import { beep } from '../lib/beep'
import { StockGrid } from '../components/StockGrid'
import { Button, EmptyState, ErrorBlock, Input, LoadingBlock } from '../components/ui'

const BIG = [
  { to: '/in', label: '扫码入库', icon: PackagePlus, cls: 'bg-emerald-600 hover:bg-emerald-700' },
  { to: '/out', label: '扫码出库', icon: PackageMinus, cls: 'bg-orange-500 hover:bg-orange-600' },
  { to: '/stock', label: '查库存', icon: Search, cls: 'bg-brand-600 hover:bg-brand-700' },
]

const totalQty = (storeId: number) => loadScanList(scanListKey('out', storeId)).reduce((n, l) => n + l.qty, 0)

export default function Home() {
  useDocTitle('')
  const navigate = useNavigate()
  const { store } = useCurrentStore()
  const storeId = store!.id
  const { data } = useApi(() => api.summary.today(storeId), [storeId])

  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const search = useApi(() => (q ? api.stock.query({ store_id: storeId, q }) : Promise.resolve(null)), [storeId, q])

  // 出库清单与「扫码出库」页共用同一份（按门店分开保存）
  const [outCount, setOutCount] = useState(() => totalQty(storeId))
  const [added, setAdded] = useState('')
  useEffect(() => {
    setOutCount(totalQty(storeId))
    setAdded('')
    // 另一个标签页（如出库页）改了清单：同步件数
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === scanListKey('out', storeId)) setOutCount(totalQty(storeId))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [storeId])

  // 扫码枪随时可用：焦点不在输入框时（例如刚点完格子、刚换完门店），按键自动回到搜索框
  const formRef = useRef<HTMLFormElement>(null)
  const focusSearch = () => {
    const input = formRef.current?.querySelector('input')
    input?.focus()
    input?.select()
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return
      const el = document.activeElement
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return
      if (document.querySelector('[role="dialog"]')) return
      focusSearch()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  function addToOut(ps: ProductStock, cell: StockCell) {
    const sku = cellToSkuView(ps, cell)
    if (!sku) return
    const key = scanListKey('out', storeId)
    const next = scanListReducer(loadScanList(key), { type: 'add', sku })
    saveScanList(key, next)
    setOutCount(next.reduce((n, l) => n + l.qty, 0))
    setAdded(`已加入出库清单：${cell.color} / ${cell.size}`)
    beep('ok')
    // 焦点回到搜索框：下一次扫码的回车不会再点到这个格子
    focusSearch()
  }

  return (
    <div className={`space-y-6 py-2 ${outCount > 0 ? 'pb-28' : ''}`}>
      <form ref={formRef} className="flex gap-2" onSubmit={(e) => {
        e.preventDefault()
        setQ(normalizeScan(text))
        // 选中已输入的内容：下一次扫码会直接替换，而不是接在后面
        e.currentTarget.querySelector('input')?.select()
      }}>
        <Input className="h-16 text-2xl" value={text} onChange={(e) => setText(e.target.value)} placeholder="输入款号、名称，或直接扫条码" autoFocus />
        <Button type="submit" className="h-16 px-8 text-xl"><Search size={24} /> 查库存</Button>
      </form>

      {q && (
        <div className="space-y-4">
          {search.loading && !search.data ? <LoadingBlock /> : search.error ? <ErrorBlock message={search.error} onRetry={search.reload} /> : !search.data?.length ? (
            <EmptyState title="没有找到商品" description="换个关键词试试" />
          ) : (
            <>
              <p className="text-lg text-slate-500">
                {added ? <span className="font-semibold text-orange-600">{added}</span> : '点数字 = 加入出库清单 1 件（不会马上扣库存）'}
              </p>
              {search.data.map((ps) => (
                <StockGrid key={ps.product.id} data={ps} onCellClick={(cell) => addToOut(ps, cell)}
                  cellTitle={(cell) => (cell.status === 'active' ? '点一下加入出库' : '已停用，不能出库')} />
              ))}
            </>
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        {BIG.map(({ to, label, icon: Icon, cls }) => (
          <Link key={to} to={to} className={`flex h-24 items-center justify-center gap-3 rounded-2xl text-2xl font-bold text-white shadow-lg transition ${cls}`}>
            <Icon size={36} strokeWidth={1.8} />
            {label}
          </Link>
        ))}
      </div>
      <div className="rounded-2xl bg-white p-6 text-center text-2xl text-slate-700 shadow-sm">
        今天（{store?.name}）：
        <span className="mx-2 font-bold text-emerald-600">进货 {data?.in ?? 0} 件</span>·
        <span className="mx-2 font-bold text-orange-600">出库 {data?.out ?? 0} 件</span>·
        <span className="mx-2 font-bold text-blue-600">退货 {data?.return ?? 0} 件</span>
      </div>
      <div className="flex flex-wrap justify-center gap-4 text-lg">
        <Link to="/records" className="flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-slate-600 shadow-sm hover:text-brand-700"><ClipboardList size={20} />记录</Link>
        <Link to="/catalog" className="flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-slate-600 shadow-sm hover:text-brand-700"><Shirt size={20} />商品资料</Link>
        <Link to="/settings" className="flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-slate-600 shadow-sm hover:text-brand-700"><Settings size={20} />设置</Link>
      </div>

      {outCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-orange-200 bg-orange-50/95 shadow-lg backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
            <span className="text-2xl font-bold text-orange-700">出库清单：{outCount} 件</span>
            <Button className="h-14 bg-orange-500 px-8 text-xl hover:bg-orange-600" onClick={() => navigate('/out')}>去确认出库 →</Button>
          </div>
        </div>
      )}
    </div>
  )
}
