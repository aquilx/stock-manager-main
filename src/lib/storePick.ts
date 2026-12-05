import type { Store } from '../../shared/types'

/**
 * 浏览器记住的门店仍然启用则沿用；否则默认进入第一家启用的门店（一般就是"一店"）。
 * 只有一家启用门店都没有时返回 null（显示"添加门店"）。
 */
export function pickValidStore(saved: number | null, stores: Store[]): number | null {
  const active = stores.filter((s) => s.status === 'active').sort((a, b) => a.id - b.id)
  if (saved !== null && active.some((s) => s.id === saved)) return saved
  return active[0]?.id ?? null
}
