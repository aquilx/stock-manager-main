export { compareSizes } from '../../shared/types'

/** 单行数量上限（与出入库单一致） */
export const MAX_CELL_QTY = 9999

export function cellKey(color: string, size: string): string {
  return `${color}\u0000${size}`
}

export interface GridItem { color: string; size: string; qty: number }

/**
 * 颜色 × 尺码表里填的数量 → 要加入清单的行（先按颜色、再按尺码的顺序）。
 * 空或 0 的格子跳过；不是 1–9999 整数的格子列入 invalid（"颜色 / 尺码"）。
 */
export function gridItems(colors: string[], sizes: string[], qty: Record<string, string>): { items: GridItem[]; total: number; invalid: string[] } {
  const items: GridItem[] = []
  const invalid: string[] = []
  for (const color of colors) {
    for (const size of sizes) {
      const text = (qty[cellKey(color, size)] ?? '').normalize('NFKC').trim()
      if (!text || text === '0') continue
      const n = /^\d+$/.test(text) ? Number(text) : NaN
      if (!Number.isInteger(n) || n < 1 || n > MAX_CELL_QTY) invalid.push(`${color} / ${size}`)
      else items.push({ color, size, qty: n })
    }
  }
  return { items, total: items.reduce((s, i) => s + i.qty, 0), invalid }
}
