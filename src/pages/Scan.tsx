import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { CheckCircle2, Hand, Minus, Plus, Trash2, XCircle } from 'lucide-react'
import type { ProductDetail, ScanResult, SkuView } from '../../shared/types'
import { api, errorMessage } from '../lib/api'
import { beep } from '../lib/beep'
import { useDocTitle } from '../lib/hooks'
import { loadScanList, saveScanList, scanListKey, scanListReducer } from '../lib/scanList'
import { centsToYuan, skuLabel, yuanToCents } from '../lib/skuView'
import { useCurrentStore } from '../lib/store'
import { useFeedback } from '../lib/feedback'
import { BarcodeInput } from '../components/BarcodeInput'
import { RegisterDialog } from '../components/RegisterDialog'
import { PickSkuDialog } from '../components/PickSkuDialog'
import { ProductPicker } from '../components/ProductPicker'
import { Button, cn } from '../components/ui'

type InKind = 'in' | 'opening' | 'return'
const MAX_LINE_QTY = 9999
type Dialog =
  | { kind: 'register'; code: string; resolve: (r: ScanResult | null) => void }
  | { kind: 'pick'; product: ProductDetail; resolve: (s: SkuView | null) => void }
  | { kind: 'manual' }

const THEME = {
  in: { title: '扫码入库', verb: '入库', bg: 'bg-emerald-600', btn: 'bg-emerald-600 hover:bg-emerald-700', tone: 'emerald' as const },
  opening: { title: '期初入库', verb: '入库', bg: 'bg-teal-600', btn: 'bg-teal-600 hover:bg-teal-700', tone: 'emerald' as const },
  return: { title: '退货入库', verb: '退货入库', bg: 'bg-blue-600', btn: 'bg-blue-600 hover:bg-blue-700', tone: 'blue' as const },
  out: { title: '扫码出库', verb: '出库', bg: 'bg-orange-500', btn: 'bg-orange-500 hover:bg-orange-600', tone: 'orange' as const },
}

function newToken(): string {
  // 局域网 http 访问不是安全上下文，crypto.randomUUID 可能不可用
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
}

export default function Scan({ mode }: { mode: 'in' | 'out' }) {
  const { store } = useCurrentStore()
  const storeId = store!.id
  const { toast, confirm } = useFeedback()
  const key = scanListKey(mode, storeId)
  const [lines, dispatch] = useReducer(scanListReducer, key, loadScanList)
  const [restored, setRestored] = useState(() => lines.length > 0)
  const [inKind, setInKind] = useState<InKind>('in')
  const kind = mode === 'out' ? 'out' : inKind
  const theme = THEME[kind]
  useDocTitle(theme.title)

  const [lastSkuId, setLastSkuId] = useState<number | null>(null)
  const [message, setMessage] = useState<{ type: 'error' | 'done'; text: string } | null>(null)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [stockMap, setStockMap] = useState<Record<number, number>>({})
  const [submitting, setSubmitting] = useState(false)
  const tokenRef = useRef<string | null>(null)
  const queue = useRef<string[]>([])
  const busy = useRef(false)

  // 切换门店：换成该门店自己的清单
  const loadedKey = useRef(key)
  useEffect(() => {
    if (loadedKey.current === key) return
    loadedKey.current = key
    const restoredLines = loadScanList(key)
    dispatch({ type: 'replace', lines: restoredLines })
    setRestored(restoredLines.length > 0)
    setStockMap({})
  }, [key])

  // 另一个标签页（如首页点格子）改了同一份清单：重新读取，避免互相覆盖
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === loadedKey.current) dispatch({ type: 'replace', lines: loadScanList(loadedKey.current) })
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => {
    saveScanList(loadedKey.current, lines)
    tokenRef.current = null
  }, [lines])

  const refreshStock = useCallback(async (sku: SkuView) => {
    if (mode !== 'out') return
    try {
      const { qty } = await api.stock.sku(sku.id, storeId)
      setStockMap((m) => ({ ...m, [sku.id]: qty }))
    } catch { /* 库存提示失败不影响扫码 */ }
  }, [mode, storeId])

  // 出库：恢复的清单也要显示库存
  useEffect(() => {
    if (mode === 'out') for (const l of lines) if (stockMap[l.sku.id] === undefined) void refreshStock(l.sku)
  }, [lines, mode, refreshStock, stockMap])

  function add(sku: SkuView) {
    dispatch({ type: 'add', sku })
    setLastSkuId(sku.id)
    setMessage(null)
    setRestored(false)
    beep('ok')
  }

  function showError(text: string) {
    beep('error')
    setMessage({ type: 'error', text })
  }

  const ask = <T,>(make: (resolve: (v: T | null) => void) => Dialog) =>
    new Promise<T | null>((resolve) => setDialog(make((v) => { setDialog(null); resolve(v) })))

  async function handleCode(code: string) {
    let result: ScanResult
    try {
      result = await api.scan.resolve(code)
    } catch (err) {
      showError(errorMessage(err))
      return
    }
    if (result.type === 'unknown') {
      if (mode === 'out') { showError(`这个条码还没入过库，请先入库（${code}）`); return }
      beep('attention')
      const registered = await ask<ScanResult>((resolve) => ({ kind: 'register', code, resolve }))
      if (!registered) return
      result = registered
    }
    if (result.type === 'product') {
      const product = result.product
      const sku = await ask<SkuView>((resolve) => ({ kind: 'pick', product, resolve }))
      if (!sku) return
      add(sku)
      return
    }
    if (result.type === 'sku') add(result.sku)
  }
  const handleRef = useRef(handleCode)
  handleRef.current = handleCode

  // 扫码串行处理：连续快速扫码不会丢、不会合并
  const onScan = useCallback((code: string) => {
    queue.current.push(code)
    if (busy.current) return
    busy.current = true
    void (async () => {
      try {
        while (queue.current.length) await handleRef.current(queue.current.shift()!)
      } finally {
        busy.current = false
      }
    })()
  }, [])

  useEffect(() => {
    if (lastSkuId !== null && mode === 'out') {
      const line = lines.find((l) => l.sku.id === lastSkuId)
      if (line && stockMap[line.sku.id] === undefined) void refreshStock(line.sku)
    }
  }, [lastSkuId, lines, mode, refreshStock, stockMap])

  const totalQty = lines.reduce((s, l) => s + l.qty, 0)
  const shortLines = mode === 'out' ? lines.filter((l) => stockMap[l.sku.id] !== undefined && l.qty > stockMap[l.sku.id]) : []

  async function submit() {
    if (!lines.length || submitting) return
    if (shortLines.length) {
      const ok = await confirm({
        title: '有商品库存不足',
        message: `${shortLines.map((l) => `${l.sku.product_name} ${l.sku.color}/${l.sku.size}`).join('、')} 系统里的库存不够。仍然出库吗？（库存会变成负数）`,
        confirmText: '仍然出库',
      })
      if (!ok) return
    }
    tokenRef.current ??= newToken()
    setSubmitting(true)
    try {
      const batch = await api.batches.commit({
        store_id: storeId,
        kind,
        client_token: tokenRef.current,
        items: lines.map((l) => ({ sku_id: l.sku.id, qty: l.qty, unit_price_cents: l.unit_price_cents })),
      })
      dispatch({ type: 'clear' })
      setLastSkuId(null)
      setStockMap({})
      setInKind('in')
      setMessage({ type: 'done', text: `已${theme.verb} ${batch.total_qty} 件（单号 #${batch.id}）` })
      beep('ok')
      toast(`已${theme.verb} ${batch.total_qty} 件`)
    } catch (err) {
      showError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  const last = lines.find((l) => l.sku.id === lastSkuId)

  return (
    <div className="space-y-4">
      <div className={cn('flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4 text-white', theme.bg)}>
        <h1 className="text-3xl font-bold">{theme.title} · {store!.name}</h1>
        {mode === 'in' && (
          <div className="flex gap-2">
            {(['opening', 'return'] as const).map((k) => (
              <button key={k} type="button" onClick={() => setInKind(inKind === k ? 'in' : k)}
                className={cn('rounded-xl border-2 px-4 py-2 text-lg font-bold transition',
                  inKind === k ? 'border-white bg-white text-slate-900' : 'border-white/60 text-white hover:bg-white/10')}>
                {inKind === k ? '✓ ' : ''}{k === 'opening' ? '期初入库' : '退货'}
              </button>
            ))}
          </div>
        )}
      </div>

      <BarcodeInput onScan={onScan} disabled={submitting} tone={theme.tone} />

      {message?.type === 'error' && (
        <div className="flex items-center gap-3 rounded-2xl border-2 border-rose-300 bg-rose-50 px-5 py-4 text-2xl font-bold text-rose-700">
          <XCircle size={30} /> {message.text}
        </div>
      )}
      {message?.type === 'done' && (
        <div className="flex items-center gap-3 rounded-2xl border-2 border-emerald-300 bg-emerald-50 px-5 py-4 text-2xl font-bold text-emerald-700">
          <CheckCircle2 size={30} /> {message.text}
        </div>
      )}
      {last && !message && (
        <div className="flex items-center gap-3 rounded-2xl bg-white px-5 py-3 text-xl text-slate-700 shadow-sm">
          <CheckCircle2 className="text-emerald-500" size={26} />
          已加入：<b>{skuLabel(last.sku)} {last.sku.color} / {last.sku.size}</b> ×{last.qty}
        </div>
      )}
      {restored && lines.length > 0 && (
        <div className="rounded-xl bg-amber-50 px-4 py-2 text-amber-800">上次还没确认的清单已恢复，可以继续扫码或直接确认。</div>
      )}

      <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
        <table className="w-full text-lg">
          <thead className="bg-slate-50 text-left text-base text-slate-500">
            <tr>
              <th className="px-4 py-3">商品</th>
              <th className="px-2 py-3">颜色</th>
              <th className="px-2 py-3">尺码</th>
              {mode === 'out' && <th className="px-2 py-3">库存</th>}
              <th className="px-2 py-3 text-center">数量</th>
              {mode === 'out' && <th className="px-2 py-3">售价(元)</th>}
              <th className="px-2 py-3" />
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const stock = stockMap[l.sku.id]
              const short = mode === 'out' && stock !== undefined && l.qty > stock
              return (
                <tr key={l.sku.id} className={cn('border-t border-slate-100', short && 'bg-rose-50')}>
                  <td className="px-4 py-3">{skuLabel(l.sku)}</td>
                  <td className="px-2 py-3 font-semibold">{l.sku.color}</td>
                  <td className="px-2 py-3 font-semibold">{l.sku.size}</td>
                  {mode === 'out' && (
                    <td className={cn('px-2 py-3', short ? 'font-bold text-rose-600' : 'text-slate-500')}>
                      {stock ?? '…'}{short && ' 库存不足'}
                    </td>
                  )}
                  <td className="px-2 py-3">
                    <div className="flex items-center justify-center gap-1">
                      <button type="button" aria-label="减少" onClick={() => dispatch({ type: 'setQty', sku_id: l.sku.id, qty: l.qty - 1 })}
                        className="rounded-lg bg-slate-100 p-2 hover:bg-slate-200"><Minus size={20} /></button>
                      <input type="number" min={1} value={l.qty}
                        onChange={(e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n > 0 && n <= MAX_LINE_QTY) dispatch({ type: 'setQty', sku_id: l.sku.id, qty: n }) }}
                        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                        className="w-16 rounded-lg border border-slate-200 py-1 text-center text-xl font-bold" />
                      <button type="button" aria-label="增加" onClick={() => dispatch({ type: 'setQty', sku_id: l.sku.id, qty: Math.min(MAX_LINE_QTY, l.qty + 1) })}
                        className="rounded-lg bg-slate-100 p-2 hover:bg-slate-200"><Plus size={20} /></button>
                    </div>
                  </td>
                  {mode === 'out' && (
                    <td className="px-2 py-3">
                      <input inputMode="decimal" defaultValue={centsToYuan(l.unit_price_cents)} placeholder="可不填"
                        onBlur={(e) => dispatch({ type: 'setPrice', sku_id: l.sku.id, cents: yuanToCents(e.target.value) })}
                        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                        className="w-24 rounded-lg border border-slate-200 px-2 py-1" />
                    </td>
                  )}
                  <td className="px-2 py-3 text-right">
                    <button type="button" aria-label="删除" onClick={() => dispatch({ type: 'remove', sku_id: l.sku.id })}
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={22} /></button>
                  </td>
                </tr>
              )
            })}
            {!lines.length && (
              <tr><td colSpan={7} className="px-4 py-14 text-center text-xl text-slate-400">还没有商品，请用扫码枪扫吊牌上的条码</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <span className="text-2xl text-slate-700">共 <b>{lines.length}</b> 种 <b>{totalQty}</b> 件</span>
          <Button variant="secondary" size="lg" onClick={() => setDialog({ kind: 'manual' })}><Hand size={18} /> 没有条码？手动选商品</Button>
          {lines.length > 0 && (
            <Button variant="ghost" size="lg" onClick={async () => {
              if (await confirm({ title: '清空清单？', message: '清单里的商品都会移除（还没有入库/出库，不影响库存）。', danger: true, confirmText: '清空' })) dispatch({ type: 'clear' })
            }}>清空</Button>
          )}
        </div>
        <button type="button" disabled={!lines.length || submitting} onClick={submit}
          className={cn('h-20 rounded-2xl px-14 text-3xl font-bold text-white shadow-lg transition disabled:cursor-not-allowed disabled:opacity-40', theme.btn)}>
          {submitting ? '正在提交…' : `确认${theme.verb}`}
        </button>
      </div>

      {dialog?.kind === 'register' && (
        <RegisterDialog code={dialog.code} onDone={(r) => dialog.resolve(r)} onCancel={() => dialog.resolve(null)} />
      )}
      {dialog?.kind === 'pick' && (
        <PickSkuDialog product={dialog.product} allowCreate={mode === 'in'} onPick={(s) => dialog.resolve(s)} onCancel={() => dialog.resolve(null)} />
      )}
      {dialog?.kind === 'manual' && (
        <ProductPicker allowCreate={mode === 'in'} onPick={(s) => { setDialog(null); add(s) }} onClose={() => setDialog(null)} />
      )}
    </div>
  )
}
