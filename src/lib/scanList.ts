import type { SkuView } from '../../shared/types'

export interface ScanLine {
  sku: SkuView
  qty: number
  unit_price_cents: number | null
}

export type ScanAction =
  | { type: 'add'; sku: SkuView; qty?: number }
  | { type: 'setQty'; sku_id: number; qty: number }
  | { type: 'remove'; sku_id: number }
  | { type: 'setPrice'; sku_id: number; cents: number | null }
  | { type: 'clear' }
  | { type: 'replace'; lines: ScanLine[] }

export function scanListReducer(state: ScanLine[], action: ScanAction): ScanLine[] {
  switch (action.type) {
    case 'add': {
      const existing = state.find((l) => l.sku.id === action.sku.id)
      const n = action.qty ?? 1
      if (existing) return [{ ...existing, qty: existing.qty + n }, ...state.filter((l) => l !== existing)]
      return [{ sku: action.sku, qty: n, unit_price_cents: action.sku.price_cents }, ...state]
    }
    case 'setQty':
      if (action.qty <= 0) return state.filter((l) => l.sku.id !== action.sku_id)
      return state.map((l) => (l.sku.id === action.sku_id ? { ...l, qty: Math.floor(action.qty) } : l))
    case 'remove':
      return state.filter((l) => l.sku.id !== action.sku_id)
    case 'setPrice':
      return state.map((l) => (l.sku.id === action.sku_id ? { ...l, unit_price_cents: action.cents } : l))
    case 'clear':
      return []
    case 'replace':
      return action.lines
  }
}

export function scanListKey(mode: string, storeId: number): string {
  return `clothing.scan.${mode}.${storeId}`
}

export function loadScanList(key: string): ScanLine[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(parsed) ? parsed.filter((l) => l?.sku?.id && l.qty > 0) : []
  } catch {
    return []
  }
}

export function saveScanList(key: string, lines: ScanLine[]): void {
  try {
    if (lines.length) localStorage.setItem(key, JSON.stringify(lines))
    else localStorage.removeItem(key)
  } catch { /* ignore quota errors */ }
}
