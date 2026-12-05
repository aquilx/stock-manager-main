import { Link } from 'react-router-dom'
import { ClipboardList, PackageMinus, PackagePlus, Search, Settings, Shirt } from 'lucide-react'
import { api } from '../lib/api'
import { useApi, useDocTitle } from '../lib/hooks'
import { useCurrentStore } from '../lib/store'

const BIG = [
  { to: '/in', label: '扫码入库', icon: PackagePlus, cls: 'bg-emerald-600 hover:bg-emerald-700' },
  { to: '/out', label: '扫码出库', icon: PackageMinus, cls: 'bg-orange-500 hover:bg-orange-600' },
  { to: '/stock', label: '查库存', icon: Search, cls: 'bg-brand-600 hover:bg-brand-700' },
]

export default function Home() {
  useDocTitle('')
  const { store } = useCurrentStore()
  const { data } = useApi(() => api.summary.today(store?.id), [store?.id])

  return (
    <div className="space-y-8 py-4">
      <div className="grid gap-5 sm:grid-cols-3">
        {BIG.map(({ to, label, icon: Icon, cls }) => (
          <Link key={to} to={to} className={`flex h-44 flex-col items-center justify-center gap-4 rounded-3xl text-3xl font-bold text-white shadow-lg transition ${cls}`}>
            <Icon size={56} strokeWidth={1.8} />
            {label}
          </Link>
        ))}
      </div>
      <div className="rounded-2xl bg-white p-6 text-center text-2xl text-slate-700 shadow-sm">
        今天（{store?.name}）：
        <span className="mx-2 font-bold text-emerald-600">进货 {data?.in ?? 0} 件</span>·
        <span className="mx-2 font-bold text-orange-600">出库 {data?.out ?? 0} 件</span>·
        <span className="mx-2 font-bold text-blue-600">退货 {data?.return ?? 0} 件</span>
      </div>
      <div className="flex flex-wrap justify-center gap-4 text-lg">
        <Link to="/records" className="flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-slate-600 shadow-sm hover:text-brand-700"><ClipboardList size={20} />记录</Link>
        <Link to="/catalog" className="flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-slate-600 shadow-sm hover:text-brand-700"><Shirt size={20} />商品资料</Link>
        <Link to="/settings" className="flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-slate-600 shadow-sm hover:text-brand-700"><Settings size={20} />设置</Link>
      </div>
    </div>
  )
}
