import type { Store } from '../../shared/types'

/** 浏览器记住的门店仍然启用则沿用；只有一家启用门店且未选择时自动选中；其余情况返回 null（需要用户选择） */
export function pickValidStore(saved: number | null, stores: Store[]): number | null {
  const active = stores.filter((s) => s.status === 'active')
  if (saved !== null && active.some((s) => s.id === saved)) return saved
  if (saved === null && active.length === 1) return active[0].id
  return null
}
