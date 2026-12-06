import type { ProductStock, StockCell } from '../../shared/types'
import { cn } from './ui'

/** 行 = 颜色，列 = 尺码；0 浅灰，负数红色 */
export function StockGrid({ data, onCellClick, storeName, cellTitle }: {
  data: ProductStock
  onCellClick?: (cell: StockCell) => void
  storeName?: (id: number) => string
  /** 鼠标悬停提示（未提供分店明细时使用） */
  cellTitle?: (cell: StockCell) => string | undefined
}) {
  const find = (color: string, size: string) => data.cells.find((c) => c.color === color && c.size === size)
  const p = data.product
  return (
    <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 px-5 py-3">
        <div className="text-xl font-bold text-slate-900">
          <span className="text-slate-500">{p.brand_name}</span> {p.name}
          {p.style_no && <span className="ml-2 text-base font-normal text-slate-400">款号 {p.style_no}</span>}
          {p.status !== 'active' && <span className="ml-2 text-sm font-normal text-slate-400">（已停用）</span>}
        </div>
        <div className="text-lg text-slate-600">合计 <b className={cn(data.total < 0 && 'text-rose-600')}>{data.total}</b> 件</div>
      </div>
      {data.cells.length === 0 ? (
        <p className="px-5 py-4 text-slate-400">还没有颜色尺码</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="text-lg">
            <thead>
              <tr className="text-slate-500">
                <th className="px-5 py-2 text-left font-medium" />
                {data.sizes.map((s) => <th key={s} className="min-w-16 px-3 py-2 text-center font-semibold">{s}</th>)}
              </tr>
            </thead>
            <tbody>
              {data.colors.map((color) => (
                <tr key={color} className="border-t border-slate-100">
                  <td className="px-5 py-2 font-semibold text-slate-700">{color}</td>
                  {data.sizes.map((size) => {
                    const cell = find(color, size)
                    if (!cell) return <td key={size} className="px-3 py-2 text-center text-slate-200">—</td>
                    const title = cell.by_store && storeName
                      ? cell.by_store.map((b) => `${storeName(b.store_id)}：${b.qty}`).join('\n')
                      : cellTitle?.(cell)
                    return (
                      <td key={size} className="px-1 py-1 text-center">
                        <button type="button" title={title} disabled={!onCellClick} onClick={() => onCellClick?.(cell)}
                          data-testid={`cell-${cell.sku_id}`}
                          className={cn('w-full rounded-lg px-2 py-1.5 text-xl font-bold transition',
                            cell.qty === 0 && 'text-slate-300',
                            cell.qty < 0 && 'text-rose-600',
                            cell.qty > 0 && 'text-slate-900',
                            cell.status !== 'active' && 'line-through',
                            onCellClick && 'hover:bg-brand-50 hover:ring-2 hover:ring-brand-200')}>
                          {cell.qty}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
