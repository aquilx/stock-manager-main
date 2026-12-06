import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type { BatchDetail, BatchKind, SkuView } from '../../shared/types'
import { api } from './api'
import { useFeedback } from './feedback'
import { findShortLines, listTotals } from './outList'
import { loadScanList, saveScanList, scanListKey, scanListReducer } from './scanList'

function newToken(): string {
  // 局域网 http 访问不是安全上下文，crypto.randomUUID 可能不可用
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
}

/**
 * 扫码清单（入库/出库共用）：按门店保存在本机，换店换清单，多个标签页同步；
 * 出库时查询库存、库存不足先确认；提交带 client_token 防重复。首页与出库页共用同一份出库清单。
 */
export function useScanList(mode: 'in' | 'out', storeId: number) {
  const { confirm } = useFeedback()
  const key = scanListKey(mode, storeId)
  const [lines, dispatch] = useReducer(scanListReducer, key, loadScanList)
  const [restored, setRestored] = useState(() => lines.length > 0)
  const [stockMap, setStockMap] = useState<Record<number, number>>({})
  const [submitting, setSubmitting] = useState(false)
  const tokenRef = useRef<string | null>(null)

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

  // 另一个标签页改了同一份清单：重新读取，避免互相覆盖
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

  // 出库：清单里每一行都显示库存（包括恢复的和其他页面加入的）
  useEffect(() => {
    if (mode === 'out') for (const l of lines) if (stockMap[l.sku.id] === undefined) void refreshStock(l.sku)
  }, [lines, mode, refreshStock, stockMap])

  const shortLines = mode === 'out' ? findShortLines(lines, stockMap) : []
  const totals = listTotals(lines)

  /** 库存不足先确认；取消、空清单或正在提交时返回 null；提交失败抛出错误 */
  async function submit(kind: Exclude<BatchKind, 'adjust'>): Promise<BatchDetail | null> {
    if (!lines.length || submitting) return null
    if (shortLines.length) {
      const ok = await confirm({
        title: '有商品库存不足',
        message: `${shortLines.map((l) => `${l.sku.product_name} ${l.sku.color}/${l.sku.size}`).join('、')} 系统里的库存不够。仍然出库吗？（库存会变成负数）`,
        confirmText: '仍然出库',
      })
      if (!ok) return null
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
      setStockMap({})
      return batch
    } finally {
      setSubmitting(false)
    }
  }

  return { lines, dispatch, restored, setRestored, stockMap, refreshStock, shortLines, totals, submitting, submit }
}

export type ScanListState = ReturnType<typeof useScanList>
