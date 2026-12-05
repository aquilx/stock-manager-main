import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Trash2 } from 'lucide-react'
import type { ProductDetail as Detail } from '../../shared/types'
import { api, errorMessage } from '../lib/api'
import { useApi, useDocTitle } from '../lib/hooks'
import { useFeedback } from '../lib/feedback'
import { centsToYuan, yuanToCents } from '../lib/skuView'
import { Button, ErrorBlock, Field, Input, LoadingBlock, Select, Textarea, cn } from '../components/ui'

export default function ProductDetail() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const { toast, confirm } = useFeedback()
  const { data, loading, error, reload, setData } = useApi(() => api.products.get(id), [id])
  useDocTitle(data?.name ?? '商品')

  const [form, setForm] = useState({ brand_name: '', name: '', style_no: '', category: '', cost: '', sale: '', notes: '' })
  useEffect(() => {
    if (data) setForm({
      brand_name: data.brand_name, name: data.name, style_no: data.style_no, category: data.category,
      cost: centsToYuan(data.cost_cents), sale: centsToYuan(data.sale_cents), notes: data.notes,
    })
  }, [data])

  const [newSku, setNewSku] = useState({ color: '', size: '' })
  const [newCode, setNewCode] = useState('')
  const [codeTarget, setCodeTarget] = useState('product')

  async function run<T>(fn: () => Promise<T>, ok?: string): Promise<T | undefined> {
    try {
      const r = await fn()
      if (ok) toast(ok)
      return r
    } catch (err) {
      toast(errorMessage(err), 'error')
      return undefined
    }
  }

  const refresh = async () => { const d = await run(() => api.products.get(id)); if (d) setData(d) }

  if (loading && !data) return <LoadingBlock />
  if (error || !data) return <ErrorBlock message={error ?? '商品不存在'} onRetry={reload} />
  const p: Detail = data

  async function save() {
    const d = await run(() => api.products.update(id, {
      brand_name: form.brand_name, name: form.name, style_no: form.style_no, category: form.category,
      cost_cents: yuanToCents(form.cost), sale_cents: yuanToCents(form.sale), notes: form.notes,
    }), '已保存')
    if (d) setData(d)
  }

  async function remove() {
    if (!await confirm({ title: `删除「${p.name}」？`, message: '只有从来没有出入库记录的商品才能删除。', danger: true, confirmText: '删除' })) return
    if (await run(() => api.products.remove(id), '已删除')) navigate('/catalog')
  }

  const skuName = (skuId: number | null) => {
    if (skuId === null) return '整款（扫码后再选颜色尺码）'
    const s = p.skus.find((x) => x.id === skuId)
    return s ? `${s.color} / ${s.size}` : '—'
  }

  return (
    <div className="space-y-6">
      <Link to="/catalog" className="inline-flex items-center gap-1 text-slate-500 hover:text-brand-700"><ArrowLeft size={18} /> 返回商品资料</Link>

      <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="mr-auto text-2xl font-bold">{p.brand_name} {p.name} {p.status !== 'active' && <span className="text-base font-normal text-slate-400">（已停用）</span>}</h1>
          <Button variant="secondary" onClick={async () => { const d = await run(() => api.products.update(id, { status: p.status === 'active' ? 'inactive' : 'active' }), p.status === 'active' ? '已停用' : '已启用'); if (d) setData(d) }}>
            {p.status === 'active' ? '停用这个款' : '重新启用'}
          </Button>
          <Button variant="ghost" onClick={remove}><Trash2 size={16} /> 删除</Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="品牌" required><Input value={form.brand_name} onChange={(e) => setForm({ ...form, brand_name: e.target.value })} /></Field>
          <Field label="名称" required><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="款号"><Input value={form.style_no} onChange={(e) => setForm({ ...form, style_no: e.target.value })} /></Field>
          <Field label="分类"><Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></Field>
          <Field label="默认进价（元，可不填）"><Input inputMode="decimal" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} /></Field>
          <Field label="默认售价（元，可不填）"><Input inputMode="decimal" value={form.sale} onChange={(e) => setForm({ ...form, sale: e.target.value })} /></Field>
        </div>
        <Field label="备注"><Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        <Button size="lg" onClick={save}>保存</Button>
      </section>

      <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-bold">颜色尺码</h2>
        <table className="w-full text-lg">
          <thead className="text-left text-base text-slate-500">
            <tr><th className="py-2">颜色</th><th>尺码</th><th>进价(元)</th><th>售价(元)</th><th>状态</th><th /></tr>
          </thead>
          <tbody>
            {p.skus.map((s) => (
              <tr key={s.id} className={cn('border-t border-slate-100', s.status !== 'active' && 'text-slate-400')}>
                <td className="py-2 font-semibold">{s.color}</td>
                <td className="font-semibold">{s.size}</td>
                <td><Input className="w-24" inputMode="decimal" defaultValue={centsToYuan(s.cost_cents)} placeholder="同款"
                  onBlur={(e) => { const c = yuanToCents(e.target.value); if (c !== s.cost_cents) void run(() => api.skus.update(s.id, { cost_cents: c }), '已保存').then(refresh) }} /></td>
                <td><Input className="w-24" inputMode="decimal" defaultValue={centsToYuan(s.sale_cents)} placeholder="同款"
                  onBlur={(e) => { const c = yuanToCents(e.target.value); if (c !== s.sale_cents) void run(() => api.skus.update(s.id, { sale_cents: c }), '已保存').then(refresh) }} /></td>
                <td>
                  <Button size="sm" variant="secondary" onClick={() => void run(() => api.skus.update(s.id, { status: s.status === 'active' ? 'inactive' : 'active' })).then(refresh)}>
                    {s.status === 'active' ? '停用' : '启用'}
                  </Button>
                </td>
                <td className="text-right">
                  <Button size="sm" variant="ghost" onClick={async () => {
                    if (await confirm({ title: `删除 ${s.color} / ${s.size}？`, danger: true, confirmText: '删除' })) void run(() => api.skus.remove(s.id), '已删除').then(refresh)
                  }}><Trash2 size={15} /></Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex flex-wrap gap-2">
          <Input className="max-w-40" value={newSku.color} onChange={(e) => setNewSku({ ...newSku, color: e.target.value })} placeholder="颜色" />
          <Input className="max-w-40" value={newSku.size} onChange={(e) => setNewSku({ ...newSku, size: e.target.value })} placeholder="尺码" />
          <Button disabled={!newSku.color.trim() || !newSku.size.trim()} onClick={async () => {
            if (await run(() => api.skus.create(id, newSku), '已添加')) { setNewSku({ color: '', size: '' }); await refresh() }
          }}>添加颜色尺码</Button>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-bold">条码</h2>
        {p.barcodes.length === 0 && <p className="text-slate-400">还没有条码</p>}
        {p.barcodes.map((b) => (
          <div key={b.code} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-2 text-lg">
            <span className="font-mono">{b.code}</span>
            <span className="text-slate-600">{skuName(b.sku_id)}</span>
            <Button size="sm" variant="ghost" onClick={async () => {
              if (await confirm({ title: `删除条码 ${b.code}？`, message: '删除后再扫这个条码会被当作新条码。', danger: true, confirmText: '删除' })) void run(() => api.barcodes.remove(b.code), '已删除').then(refresh)
            }}><Trash2 size={15} /></Button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Input className="max-w-xs" value={newCode} onChange={(e) => setNewCode(e.target.value)} placeholder="扫码或输入新条码" />
          <Select className="max-w-60" value={codeTarget} onChange={(e) => setCodeTarget(e.target.value)}>
            <option value="product">整款（扫码后再选颜色尺码）</option>
            {p.skus.filter((s) => s.status === 'active').map((s) => <option key={s.id} value={s.id}>{s.color} / {s.size}</option>)}
          </Select>
          <Button disabled={!newCode.trim()} onClick={async () => {
            const target = codeTarget === 'product' ? { product_id: id } : { sku_id: Number(codeTarget) }
            if (await run(() => api.barcodes.add(newCode.trim(), target), '已绑定')) { setNewCode(''); await refresh() }
          }}>绑定条码</Button>
        </div>
        <p className="text-sm text-slate-400">换绑：先删除旧条码，再重新绑定到正确的颜色尺码。</p>
      </section>
    </div>
  )
}
