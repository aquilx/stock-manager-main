import type { ScanLine } from './scanList'

/** 清单合计：件数；金额只有每行都填了售价时才算（否则为 null，不显示） */
export function listTotals(lines: ScanLine[]): { qty: number; amount_cents: number | null } {
  const qty = lines.reduce((n, l) => n + l.qty, 0)
  const priced = lines.length > 0 && lines.every((l) => l.unit_price_cents !== null)
  const amount_cents = priced ? lines.reduce((n, l) => n + l.qty * (l.unit_price_cents as number), 0) : null
  return { qty, amount_cents }
}

/** 系统库存已知且不够出的行 */
export function findShortLines(lines: ScanLine[], stock: Record<number, number>): ScanLine[] {
  return lines.filter((l) => stock[l.sku.id] !== undefined && l.qty > stock[l.sku.id])
}
