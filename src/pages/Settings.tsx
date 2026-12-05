import { useState } from 'react'
import dayjs from 'dayjs'
import { Download, Plus } from 'lucide-react'
import type { Store } from '../../shared/types'
import { api, errorMessage } from '../lib/api'
import { useApi, useDocTitle } from '../lib/hooks'
import { useCurrentStore } from '../lib/store'
import { useFeedback } from '../lib/feedback'
import { Button, Checkbox, Input, Modal, cn } from '../components/ui'

export default function Settings() {
  useDocTitle('设置')
  const { reloadStores } = useCurrentStore()
  const { toast, confirm } = useFeedback()
  const stores = useApi(() => api.stores.list(true), [])
  const settings = useApi(() => api.settings.get(), [])
  const [newName, setNewName] = useState('')
  const [renaming, setRenaming] = useState<Store | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [backingUp, setBackingUp] = useState(false)

  async function run(fn: () => Promise<unknown>, ok: string) {
    try {
      await fn()
      toast(ok)
      stores.reload()
      await reloadStores()
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  async function toggle(s: Store) {
    if (s.status === 'active' && !await confirm({
      title: `停用「${s.name}」？`,
      message: '停用后不能再给这家店入库出库，历史记录和库存会保留，可以随时重新启用。',
      confirmText: '停用',
      danger: true,
    })) return
    await run(() => api.stores.update(s.id, { status: s.status === 'active' ? 'inactive' : 'active' }), s.status === 'active' ? '已停用' : '已启用')
  }

  async function updateSetting(patch: { auto_backup_enabled?: boolean; auto_backup_retention?: number }) {
    try { settings.setData(await api.settings.update(patch)) } catch (err) { toast(errorMessage(err), 'error') }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold text-slate-900">设置</h1>

      <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-bold">门店</h2>
        {stores.data?.map((s) => (
          <div key={s.id} className={cn('flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-3 text-lg', s.status !== 'active' && 'text-slate-400')}>
            <span className="mr-auto font-semibold">{s.name}{s.status !== 'active' && '（已停用）'}</span>
            <Button size="sm" variant="secondary" onClick={() => { setRenaming(s); setRenameValue(s.name) }}>改名</Button>
            <Button size="sm" variant={s.status === 'active' ? 'ghost' : 'soft'} onClick={() => void toggle(s)}>{s.status === 'active' ? '停用' : '启用'}</Button>
          </div>
        ))}
        <div className="flex gap-2">
          <Input className="max-w-xs" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="新门店名称" />
          <Button disabled={!newName.trim()} onClick={() => void run(async () => { await api.stores.create(newName); setNewName('') }, '已添加')}><Plus size={16} /> 添加门店</Button>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-bold">备份</h2>
        {settings.data && (
          <>
            <p className="text-slate-600">
              上次备份：{settings.data.last_auto_backup_at ? dayjs(settings.data.last_auto_backup_at).format('YYYY-MM-DD HH:mm') : '还没有备份过'}
              <br /><span className="text-sm text-slate-400">备份文件保存在：{settings.data.backup_dir}</span>
            </p>
            <Checkbox checked={settings.data.auto_backup_enabled} onChange={(v) => void updateSetting({ auto_backup_enabled: v })} label="每天自动备份一次" className="text-base" />
            <label className="flex items-center gap-2 text-slate-600">
              保留最近
              <Input type="number" min={1} max={60} className="w-20" defaultValue={settings.data.auto_backup_retention}
                onBlur={(e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 1 && n <= 60) void updateSetting({ auto_backup_retention: n }) }} />
              份
            </label>
          </>
        )}
        <div className="flex flex-wrap gap-2">
          <Button loading={backingUp} onClick={async () => {
            setBackingUp(true)
            try { const r = await api.backup.run(); toast(`已备份：${r.name}`); settings.reload() } catch (err) { toast(errorMessage(err), 'error') } finally { setBackingUp(false) }
          }}>立即备份</Button>
          <a href={api.backup.downloadUrl}><Button variant="secondary"><Download size={16} /> 下载备份到这台电脑</Button></a>
        </div>
      </section>

      {renaming && (
        <Modal open onClose={() => setRenaming(null)} title="门店改名"
          footer={<>
            <Button variant="secondary" onClick={() => setRenaming(null)}>取消</Button>
            <Button disabled={!renameValue.trim()} onClick={async () => { await run(() => api.stores.update(renaming.id, { name: renameValue }), '已改名'); setRenaming(null) }}>保存</Button>
          </>}>
          <Input value={renameValue} onChange={(e) => setRenameValue(e.target.value)} autoFocus />
        </Modal>
      )}
    </div>
  )
}
