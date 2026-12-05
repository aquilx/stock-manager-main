// 接口冒烟测试：请在临时数据目录启动服务后运行
//   DATA_DIR=$(mktemp -d) PORT=8799 pnpm start
//   BASE_URL=http://127.0.0.1:8799 pnpm test:api
import assert from 'node:assert/strict'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787'
const STAMP = Date.now().toString(36)

async function req(path, options = {}) {
  const res = await fetch(BASE + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  })
  const text = await res.text()
  let body = null
  try { body = text ? JSON.parse(text) : null } catch { body = text }
  return { status: res.status, body }
}

let passed = 0
function ok(label) { passed += 1; console.log(`  ✓ ${label}`) }

try {
  let r = await req('/api/health')
  assert.equal(r.status, 200)
  ok('健康检查')

  r = await req('/api/auth/status')
  assert.equal(r.status, 404)
  ok('不再有登录接口')

  r = await req('/api/stores', { method: 'POST', body: { name: `测试店-${STAMP}` } })
  assert.equal(r.status, 201, JSON.stringify(r.body))
  const store = r.body
  ok('新建门店')

  const code = `T${STAMP}`
  r = await req(`/api/scan/${encodeURIComponent(code)}`)
  assert.equal(r.body.type, 'unknown')
  ok('陌生条码识别为 unknown')

  r = await req('/api/scan/register', {
    method: 'POST',
    body: { code, brand_name: '测试牌', product_name: '测试T恤', color: '白色', size: 'M', whole_product: false },
  })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  assert.equal(r.body.type, 'sku')
  const skuId = r.body.sku.id
  ok('陌生条码建档（不填价格）')

  r = await req(`/api/scan/${encodeURIComponent(code)}`)
  assert.equal(r.body.type, 'sku')
  ok('再次扫码直接识别')

  r = await req('/api/batches', { method: 'POST', body: { store_id: store.id, kind: 'in', items: [{ sku_id: skuId, qty: 2 }] } })
  assert.equal(r.status, 201, JSON.stringify(r.body))
  ok('进货入库')

  r = await req('/api/batches', { method: 'POST', body: { store_id: store.id, kind: 'out', items: [{ sku_id: skuId, qty: 3 }], client_token: `ct-${STAMP}` } })
  assert.equal(r.status, 201)
  const outId = r.body.id
  r = await req('/api/batches', { method: 'POST', body: { store_id: store.id, kind: 'out', items: [{ sku_id: skuId, qty: 3 }], client_token: `ct-${STAMP}` } })
  assert.equal(r.body.id, outId)
  ok('同一 client_token 只生成一张单')

  const cellQty = async () => {
    const s = await req(`/api/stock?store_id=${store.id}&q=${encodeURIComponent(code)}`)
    return s.body[0].cells.find((c) => c.sku_id === skuId).qty
  }
  assert.equal(await cellQty(), -1)
  ok('库存可为负数')

  r = await req(`/api/batches/${outId}/void`, { method: 'POST' })
  assert.equal(r.status, 200)
  assert.equal(r.body.status, 'voided')
  assert.equal(await cellQty(), 2)
  ok('作废出库单')

  r = await req('/api/stock/adjust', { method: 'POST', body: { store_id: store.id, sku_id: skuId, actual_qty: 5 } })
  assert.equal(r.status, 200)
  assert.equal(await cellQty(), 5)
  ok('盘点调整')

  r = await req(`/api/summary/today?store_id=${store.id}`)
  assert.deepEqual(r.body, { in: 2, out: 0, return: 0 })
  ok('今日统计')

  r = await req(`/api/batches?store_id=${store.id}`)
  assert.equal(r.body.total, 4)
  ok('单据列表')

  r = await req('/api/batches', { method: 'POST', body: { store_id: store.id, kind: 'in', items: [{ sku_id: skuId }] } })
  assert.equal(r.status, 422)
  ok('非法请求返回 422')

  const odd = `A/B-50%-${STAMP}`
  r = await req('/api/scan/register', { method: 'POST', body: { code: odd, brand_name: '测试牌', product_name: '斜杠款', color: '黑色', size: 'L', whole_product: false } })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  r = await req(`/api/scan/${encodeURIComponent(odd)}`)
  assert.equal(r.status, 200, JSON.stringify(r.body))
  assert.equal(r.body.type, 'sku')
  r = await req(`/api/barcodes/${encodeURIComponent(odd)}`, { method: 'DELETE' })
  assert.equal(r.status, 200)
  r = await req(`/api/scan/${encodeURIComponent(odd)}`)
  assert.equal(r.body.type, 'unknown')
  ok('条码含 / 和 % 可以扫码和删除')

  r = await req('/api/batches', { method: 'POST', body: { store_id: store.id, kind: 'in', items: [{ sku_id: skuId, qty: 36901234567890 }] } })
  assert.equal(r.status, 422)
  ok('超大数量被拒绝')

  console.log(`\n全部通过：${passed} 项`)
} catch (err) {
  console.error('\n测试失败：', err)
  process.exit(1)
}
