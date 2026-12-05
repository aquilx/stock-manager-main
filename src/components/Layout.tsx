import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { ChevronDown, ClipboardList, Home, PackageMinus, PackagePlus, Search, Settings, Shirt } from 'lucide-react'
import { useCurrentStore } from '../lib/store'
import { StoreGate, StorePickerModal } from './StorePicker'
import { ErrorBlock, LoadingBlock, cn } from './ui'

const NAV = [
  { to: '/', label: '首页', icon: Home, end: true },
  { to: '/in', label: '入库', icon: PackagePlus },
  { to: '/out', label: '出库', icon: PackageMinus },
  { to: '/stock', label: '库存', icon: Search },
  { to: '/records', label: '记录', icon: ClipboardList },
  { to: '/catalog', label: '商品资料', icon: Shirt },
  { to: '/settings', label: '设置', icon: Settings },
]

export default function Layout() {
  const { store, loading, error, reloadStores } = useCurrentStore()
  const [picking, setPicking] = useState(false)

  if (loading) return <LoadingBlock className="min-h-dvh" />
  if (error) return <div className="p-10"><ErrorBlock message={error} onRetry={() => void reloadStores()} /></div>
  if (!store) return <StoreGate />

  return (
    <div className="min-h-dvh bg-[#f5f6fa]">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <span className="hidden text-lg font-bold text-slate-900 sm:block">服装库存管家</span>
          <nav className="flex flex-1 gap-1 overflow-x-auto">
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) => cn(
                  'flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-[15px] font-medium transition',
                  isActive ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100',
                )}
              >
                <Icon size={18} /> {label}
              </NavLink>
            ))}
          </nav>
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="flex shrink-0 items-center gap-1 rounded-xl border-2 border-brand-200 bg-brand-50 px-3 py-1.5 text-lg font-bold text-brand-700 hover:border-brand-400"
          >
            {store.name} <ChevronDown size={18} />
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
      <StorePickerModal open={picking} onClose={() => setPicking(false)} />
    </div>
  )
}
