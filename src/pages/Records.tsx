import { useState } from 'react'
import dayjs from 'dayjs'
import { BATCH_KIND_LABEL, type BatchDetail, type BatchKind } from '../../shared/types'
import { api, errorMessage } from '../lib/api'
import { useApi, useDocTitle } from '../lib/hooks'
import { useCurrentStore } from '../lib/store'
import { useFeedback } from '../lib/feedback'
import { skuLabel } from '../lib/skuView'
import { Badge, Button, Drawer, EmptyState, ErrorBlock, Input, LoadingBlock, Pagination, Select, type BadgeTone } from '../components/ui'

const KIND_TONE: Record<BatchKind, BadgeTone> = { in: 'green', opening: 'cyan', return: 'blue', out: 'amber', adjust: 'violet' }
const PAGE_SIZE = 30

export default function Records() {
  useDocTitle('记录')
  const { store, stores } = useCurrentStore()
  const { toast, confirm } = useFeedback()
  const [from, setFrom] = useState(() => dayjs().subtract(6, 'day').format('YYYY-MM-DD'))
  const [to, setTo] = useState(() => dayjs().format('YYYY-MM-DD'))
  const [kind, setKind] = useState<BatchKind | ''>('')
  const [scope, setScope] = useState<string>('current')
  const [page, setPage] = useState(1)
  const storeId = scope === 'current' ? store!.id : scope === 'all' ? undefined : Number(scope)
  const { data, loading, error, reload } = useApi(
    () => api.batches.list({ store_id: storeId, kind: kind || undefined, from, to, page }),
    [storeId, kind, from, to, page],
  )
  const [detail, setDetail] = useState<BatchDetail | null>(null)
  const [voiding, setVoiding] = useState(false)

  async function open(id: number) {
    try { setDetail(await api.batches.get(id)) } catch (err) { toast(errorMessage(err), 'error') }
  }

  async function doVoid() {
    if (!detail) return
    const ok = await confirm({
      title: `作废 #${detail.id} 这张单？`,
      message: '作废后库存会退回到这张单之前的数量，并留下一条作废记录。不能撤销。',
      confirmText: '确认作废',
      danger: true,
    })
    if (!ok) return
    setVoiding(true)
    try {
      setDetail(await api.batches.void(detail.id))
      toast('已作废')
      reload()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setVoiding(false)
    }
  }

  const filters = (fn: () => void) => { fn(); setPage(1) }

  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold text-slate-900">出入库记录</h1>
      <div className="flex flex-wrap items-end gap-3 rounded-2xl bg-white p-4 shadow-sm">
        <label className="text-sm text-slate-500">从<Input type="date" value={from} onChange={(e) => filters(() => setFrom(e.target.value))} /></label>
        <label className="text-sm text-slate-500">到<Input type="date" value={to} onChange={(e) => filters(() => setTo(e.target.value))} /></label>
        <label className="text-sm text-slate-500">类型
          <Select value={kind} onChange={(e) => filters(() => setKind(e.target.value as BatchKind | ''))}>
            <option value="">全部类型</option>
            {(Object.keys(BATCH_KIND_LABEL) as BatchKind[]).map((k) => <option key={k} value={k}>{BATCH_KIND_LABEL[k]}</option>)}
          </Select>
        </label>
        <label className="text-sm text-slate-500">门店
          <Select value={scope} onChange={(e) => filters(() => setScope(e.target.value))}>
            <option value="current">当前门店（{store!.name}）</option>
            <option value="all">全部门店</option>
            {stores.filter((s) => s.id !== store!.id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </label>
      </div>

      {loading && !data ? <LoadingBlock /> : error ? <ErrorBlock message={error} onRetry={reload} /> : !data?.items.length ? (
        <EmptyState title="这段时间没有记录" />
      ) : (
        <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
          <table className="w-full text-lg">
            <thead className="bg-slate-50 text-left text-base text-slate-500">
              <tr><th className="px-4 py-3">时间</th><th className="px-4 py-3">门店</th><th className="px-4 py-3">类型</th><th className="px-4 py-3">件数</th><th className="px-4 py-3">单号</th></tr>
            </thead>
            <tbody>
              {data.items.map((b) => (
                <tr key={b.id} onClick={() => void open(b.id)} className="cursor-pointer border-t border-slate-100 hover:bg-brand-50/50">
                  <td className="px-4 py-3">{dayjs(b.created_at).format('MM-DD HH:mm')}</td>
                  <td className="px-4 py-3">{b.store_name}</td>
                  <td className="px-4 py-3">
                    <Badge tone={KIND_TONE[b.kind]}>{b.voids_batch_id ? `作废 #${b.voids_batch_id}` : BATCH_KIND_LABEL[b.kind]}</Badge>
                    {b.status === 'voided' && <Badge tone="red" className="ml-2">已作废</Badge>}
                  </td>
                  <td className="px-4 py-3 font-bold">{b.total_qty}</td>
                  <td className="px-4 py-3 text-slate-400">#{b.id}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t border-slate-100 px-4 py-3">
            <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onChange={setPage} />
          </div>
        </div>
      )}

      {detail && (
        <Drawer open onClose={() => setDetail(null)}
          title={`#${detail.id} ${detail.voids_batch_id ? `作废 #${detail.voids_batch_id}` : BATCH_KIND_LABEL[detail.kind]}`}
          description={`${detail.store_name} · ${dayjs(detail.created_at).format('YYYY-MM-DD HH:mm')} · 共 ${detail.total_qty} 件${detail.status === 'voided' ? ' · 已作废' : ''}`}
          footer={detail.status === 'done' && !detail.voids_batch_id
            ? <Button variant="danger" size="lg" loading={voiding} onClick={doVoid}>作废这张单</Button>
            : undefined}>
          <div className="space-y-2">
            {detail.items.map((it) => (
              <div key={it.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-lg">
                <div>
                  <div>{skuLabel(it)}</div>
                  <div className="font-semibold">{it.color} / {it.size}</div>
                </div>
                <div className="text-right">
                  <div className="text-xl font-bold">{detail.kind === 'adjust' ? (it.qty > 0 ? `+${it.qty}` : it.qty) : Math.abs(it.qty)} 件</div>
                  {it.unit_price_cents !== null && <div className="text-sm text-slate-500">¥{(it.unit_price_cents / 100).toFixed(2)}</div>}
                </div>
              </div>
            ))}
          </div>
        </Drawer>
      )}
    </div>
  )
}
