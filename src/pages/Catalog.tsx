import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { api, errorMessage } from '../lib/api'
import { useApi, useDebounced, useDocTitle } from '../lib/hooks'
import { useFeedback } from '../lib/feedback'
import { Button, Checkbox, EmptyState, ErrorBlock, Field, Input, LoadingBlock, Modal, Select } from '../components/ui'

export default function Catalog() {
  useDocTitle('商品资料')
  const navigate = useNavigate()
  const { toast } = useFeedback()
  const [q, setQ] = useState('')
  const debounced = useDebounced(q, 250)
  const [brandId, setBrandId] = useState(0)
  const [showInactive, setShowInactive] = useState(false)
  const brands = useApi(() => api.brands.list(), [])
  const { data, loading, error, reload } = useApi(
    () => api.products.search({ q: debounced, brand_id: brandId || undefined, all: showInactive }),
    [debounced, brandId, showInactive],
  )

  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState({ brand_name: '', name: '', style_no: '' })
  const [saving, setSaving] = useState(false)

  async function create() {
    setSaving(true)
    try {
      const p = await api.products.create(form)
      navigate(`/catalog/${p.id}`)
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-3xl font-bold text-slate-900">商品资料</h1>
        <Button size="lg" onClick={() => setCreating(true)}><Plus size={18} /> 新建款</Button>
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-4 shadow-sm">
        <Input className="max-w-sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder="款号、名称、品牌或条码" />
        <Select className="max-w-48" value={brandId} onChange={(e) => setBrandId(Number(e.target.value))}>
          <option value={0}>全部品牌</option>
          {brands.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
        <Checkbox checked={showInactive} onChange={setShowInactive} label="显示已停用" />
      </div>

      {loading && !data ? <LoadingBlock /> : error ? <ErrorBlock message={error} onRetry={reload} /> : !data?.length ? (
        <EmptyState title="没有商品" description="扫码入库时遇到新条码会自动建档，也可以点右上角新建" />
      ) : (
        <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
          {data.length >= 200 && <div className="bg-amber-50 px-4 py-3 text-amber-800">只显示前 200 款，找不到请用上面的搜索或品牌筛选。</div>}
          <table className="w-full text-lg">
            <thead className="bg-slate-50 text-left text-base text-slate-500">
              <tr><th className="px-4 py-3">品牌</th><th className="px-4 py-3">名称</th><th className="px-4 py-3">款号</th><th className="px-4 py-3">颜色尺码</th><th className="px-4 py-3">状态</th></tr>
            </thead>
            <tbody>
              {data.map((p) => (
                <tr key={p.id} className="border-t border-slate-100 hover:bg-brand-50/50">
                  <td className="px-4 py-3 text-slate-500">{p.brand_name}</td>
                  <td className="px-4 py-3"><Link className="font-semibold text-brand-700 hover:underline" to={`/catalog/${p.id}`}>{p.name}</Link></td>
                  <td className="px-4 py-3">{p.style_no || '—'}</td>
                  <td className="px-4 py-3">{p.sku_count ?? 0}</td>
                  <td className="px-4 py-3">{p.status === 'active' ? '启用' : <span className="text-slate-400">已停用</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {creating && (
        <Modal open onClose={() => setCreating(false)} title="新建款"
          footer={<>
            <Button variant="secondary" onClick={() => setCreating(false)}>取消</Button>
            <Button loading={saving} disabled={!form.brand_name.trim() || !form.name.trim()} onClick={create}>创建</Button>
          </>}>
          <div className="space-y-3">
            <Field label="品牌" required>
              <Input list="catalog-brands" value={form.brand_name} onChange={(e) => setForm({ ...form, brand_name: e.target.value })} />
              <datalist id="catalog-brands">{brands.data?.map((b) => <option key={b.id} value={b.name} />)}</datalist>
            </Field>
            <Field label="名称" required><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="款号"><Input value={form.style_no} onChange={(e) => setForm({ ...form, style_no: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </div>
  )
}
