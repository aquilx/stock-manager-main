import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Minus, Plus, ScanLine, Trash2, XCircle } from 'lucide-react'
import type { BatchDetail } from '../../shared/types'
import { errorMessage } from '../lib/api'
import { beep } from '../lib/beep'
import { useFeedback } from '../lib/feedback'
import { centsToYuan, skuLabel, yuanToCents } from '../lib/skuView'
import type { ScanListState } from '../lib/useScanList'
import { cn } from './ui'

const MAX_LINE_QTY = 9999

/** 首页右侧的出库清单：看、改数量/售价、删除、清空、确认出库（与出库页共用同一份清单） */
export function OutListPanel({ list, onDone, onAfterAction }: {
  list: ScanListState
  onDone?: (batch: BatchDetail) => void
  /** 点了 + / − / 删除之后（首页用来把焦点还给搜索框） */
  onAfterAction?: () => void
}) {
  const { confirm, toast } = useFeedback()
  const { lines, dispatch, stockMap, totals, submitting } = list
  const [message, setMessage] = useState<{ type: 'done' | 'error'; text: string } | null>(null)

  // 清单又有了新内容：上一次的结果提示不再显示
  useEffect(() => { if (lines.length) setMessage(null) }, [lines])

  const act = (fn: () => void) => () => { fn(); onAfterAction?.() }

  async function submit() {
    try {
      const batch = await list.submit('out')
      if (!batch) return
      setMessage({ type: 'done', text: `已出库 ${batch.total_qty} 件（单号 #${batch.id}）` })
      beep('ok')
      toast(`已出库 ${batch.total_qty} 件`)
      onDone?.(batch)
    } catch (err) {
      beep('error')
      setMessage({ type: 'error', text: errorMessage(err) })
    }
  }

  return (
    <div data-testid="out-panel" className="flex flex-col overflow-hidden rounded-2xl border-2 border-orange-200 bg-white shadow-sm">
      <div className="flex items-center justify-between bg-orange-500 px-5 py-3 text-white">
        <h2 className="text-2xl font-bold">出库清单</h2>
        <Link to="/out" className="flex items-center gap-1 rounded-lg px-2 py-1 text-base text-orange-50 hover:bg-white/15">
          <ScanLine size={18} />去出库页扫码
        </Link>
      </div>

      {message && (
        <div className={cn('flex items-center gap-2 px-5 py-3 text-lg font-bold',
          message.type === 'done' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700')}>
          {message.type === 'done' ? <CheckCircle2 size={22} /> : <XCircle size={22} />} {message.text}
        </div>
      )}

      {lines.length === 0 ? (
        <p className="px-5 py-12 text-center text-lg text-slate-400">在左边查到衣服后，点数字加入出库</p>
      ) : (
        <ul className="max-h-[55vh] divide-y divide-slate-100 overflow-y-auto">
          {lines.map((l) => {
            const stock = stockMap[l.sku.id]
            const short = stock !== undefined && l.qty > stock
            return (
              <li key={l.sku.id} className={cn('space-y-2 px-4 py-3', short && 'bg-rose-50')}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm text-slate-500">{skuLabel(l.sku)}</div>
                    <div className="text-xl font-bold text-slate-900">{l.sku.color} / {l.sku.size}</div>
                  </div>
                  <button type="button" aria-label="删除" onClick={act(() => dispatch({ type: 'remove', sku_id: l.sku.id }))}
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={20} /></button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button type="button" aria-label="减少" onClick={act(() => dispatch({ type: 'setQty', sku_id: l.sku.id, qty: l.qty - 1 }))}
                      className="rounded-lg bg-slate-100 p-2 hover:bg-slate-200"><Minus size={18} /></button>
                    <input type="number" min={1} value={l.qty} aria-label="数量"
                      onChange={(e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n > 0 && n <= MAX_LINE_QTY) dispatch({ type: 'setQty', sku_id: l.sku.id, qty: n }) }}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                      className="w-14 rounded-lg border border-slate-200 py-1 text-center text-lg font-bold" />
                    <button type="button" aria-label="增加" onClick={act(() => dispatch({ type: 'setQty', sku_id: l.sku.id, qty: Math.min(MAX_LINE_QTY, l.qty + 1) }))}
                      className="rounded-lg bg-slate-100 p-2 hover:bg-slate-200"><Plus size={18} /></button>
                  </div>
                  <span className={cn('text-base', short ? 'font-bold text-rose-600' : 'text-slate-500')}>
                    库存 {stock ?? '…'}{short && ' 库存不足'}
                  </span>
                </div>
                <label className="flex items-center gap-2 text-base text-slate-500">
                  售价
                  {/* key 含价格：其他页面改了价格时输入框跟着更新 */}
                  <input key={`${l.sku.id}:${l.unit_price_cents}`} inputMode="decimal" defaultValue={centsToYuan(l.unit_price_cents)} placeholder="可不填"
                    onBlur={(e) => dispatch({ type: 'setPrice', sku_id: l.sku.id, cents: yuanToCents(e.target.value) })}
                    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                    className="w-24 rounded-lg border border-slate-200 px-2 py-1 text-slate-900" />
                  元
                </label>
              </li>
            )
          })}
        </ul>
      )}

      <div className="space-y-3 border-t border-slate-100 bg-slate-50 px-4 py-4">
        <div className="flex items-center justify-between">
          <span className="text-xl text-slate-700">
            共 {totals.qty} 件{totals.amount_cents !== null && ` · ¥${centsToYuan(totals.amount_cents)}`}
          </span>
          {lines.length > 0 && (
            <button type="button" className="rounded-lg px-3 py-1 text-base text-slate-500 hover:bg-slate-200"
              onClick={async () => {
                if (await confirm({ title: '清空清单？', message: '清单里的商品都会移除（还没有出库，不影响库存）。', danger: true, confirmText: '清空' })) dispatch({ type: 'clear' })
                onAfterAction?.()
              }}>清空</button>
          )}
        </div>
        <button type="button" disabled={!lines.length || submitting} onClick={submit}
          className="h-16 w-full rounded-2xl bg-orange-500 text-2xl font-bold text-white shadow-lg transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-40">
          {submitting ? '正在提交…' : '确认出库'}
        </button>
      </div>
    </div>
  )
}
