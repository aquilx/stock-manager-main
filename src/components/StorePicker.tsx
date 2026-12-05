import { useState } from 'react'
import { Store as StoreIcon } from 'lucide-react'
import { api, errorMessage } from '../lib/api'
import { useCurrentStore } from '../lib/store'
import { Button, Input, Modal, cn } from './ui'

function StoreButtons({ onPicked }: { onPicked?: () => void }) {
  const { stores, store, setStoreId } = useCurrentStore()
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {stores.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => { setStoreId(s.id); onPicked?.() }}
          className={cn(
            'flex h-20 items-center justify-center gap-3 rounded-2xl border-2 text-2xl font-bold transition',
            store?.id === s.id ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-slate-200 bg-white text-slate-800 hover:border-brand-300',
          )}
        >
          <StoreIcon size={26} /> {s.name}
        </button>
      ))}
    </div>
  )
}

function AddFirstStore() {
  const { reloadStores } = useCurrentStore()
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  async function submit() {
    setSaving(true)
    setError('')
    try {
      await api.stores.create(name)
      setName('')
      await reloadStores()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="space-y-3">
      <p className="text-lg text-slate-600">还没有门店，请先添加一家（例如：一店）。</p>
      <div className="flex gap-2">
        <Input className="h-14 text-xl" value={name} onChange={(e) => setName(e.target.value)} placeholder="门店名称"
          onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) void submit() }} autoFocus />
        <Button className="h-14 px-6 text-lg" loading={saving} disabled={!name.trim()} onClick={submit}>添加</Button>
      </div>
      {error && <p className="text-rose-600">{error}</p>}
    </div>
  )
}

/** 没有选中门店时铺满全屏，必须先选门店 */
export function StoreGate() {
  const { stores } = useCurrentStore()
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#f5f6fa] p-6">
      <div className="w-full max-w-2xl rounded-3xl bg-white p-8 shadow-xl">
        <h1 className="mb-2 text-3xl font-bold text-slate-900">服装库存管家</h1>
        <p className="mb-6 text-lg text-slate-500">{stores.length ? '请选择这台电脑所在的门店' : '欢迎使用'}</p>
        {stores.length ? <StoreButtons /> : <AddFirstStore />}
      </div>
    </div>
  )
}

export function StorePickerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="切换门店" size="lg">
      <StoreButtons onPicked={onClose} />
    </Modal>
  )
}
