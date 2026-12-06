// 界面主流程测试（Playwright Core + 本机 Edge/Chrome）
// 在临时数据目录启动服务后运行：
//   DATA_DIR=$(mktemp -d) PORT=8799 pnpm start
//   BASE_URL=http://127.0.0.1:8799 pnpm test:ui
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
].filter(Boolean)
const executablePath = CANDIDATES.find((p) => fs.existsSync(p))
assert.ok(executablePath, '找不到 Edge/Chrome，可用 BROWSER_PATH 指定浏览器路径')

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787'
const OUT = '.shots'
fs.mkdirSync(OUT, { recursive: true })
const STAMP = Date.now().toString(36)

const browser = await chromium.launch({ executablePath, headless: true })
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))

const scan = async (code) => {
  const input = page.getByTestId('barcode-input')
  await input.fill(code)
  await input.press('Enter')
}
const qtyInputs = () => page.locator('tbody input[type="number"]')

try {
  console.log('1. 选门店')
  await page.goto(BASE + '/')
  const storeName = `E2E店-${STAMP}`
  const created = await (await page.request.post(`${BASE}/api/stores`, { data: { name: storeName } })).json()
  await page.waitForLoadState('networkidle')
  await page.evaluate((id) => localStorage.setItem('clothing.storeId', String(id)), created.id)
  await page.reload()
  await page.locator('header').getByText(storeName).waitFor()
  await page.getByText('扫码入库').first().waitFor()

  console.log('2. 入库：陌生条码建档（不填价格）')
  const code = `E2E${STAMP}`
  await page.goto(BASE + '/in')
  await scan(code)
  await page.getByText(`新条码：${code}`).waitFor()
  await page.getByPlaceholder('选择或输入品牌').fill('E2E牌')
  await page.getByPlaceholder('名称，如：男士牛仔裤（必填）').fill('测试卫衣')
  await page.getByRole('button', { name: '黑色', exact: true }).click()
  await page.getByRole('button', { name: 'XL', exact: true }).click()
  await page.getByRole('button', { name: '确定' }).click()
  await page.getByText('已加入：').waitFor()
  assert.equal(await qtyInputs().first().inputValue(), '1')

  console.log('3. 连续快速扫码两次 → 数量 3')
  const input = page.getByTestId('barcode-input')
  await input.fill(code); await input.press('Enter')
  await input.fill(code); await input.press('Enter')
  await page.waitForFunction(() => document.querySelector('tbody input[type="number"]')?.value === '3')

  console.log('4. 刷新后清单仍在')
  await page.reload()
  await page.getByText('上次还没确认的清单已恢复').waitFor()
  assert.equal(await qtyInputs().first().inputValue(), '3')

  console.log('5. 确认入库（双击）只生成一张单')
  await page.getByRole('button', { name: '确认入库' }).dblclick()
  await page.getByText(/已入库 3 件/).first().waitFor()
  const stores = await (await page.request.get(`${BASE}/api/stores`)).json()
  const store = stores.find((s) => s.name === storeName)
  const batches = await (await page.request.get(`${BASE}/api/batches?store_id=${store.id}`)).json()
  assert.equal(batches.total, 1)

  console.log('6. 首页进货数')
  await page.goto(BASE + '/')
  await page.getByText('进货 3 件').waitFor()

  console.log('7. 出库：未知条码提示、库存不足标红')
  await page.goto(BASE + '/out')
  await scan(`NOPE${STAMP}`)
  await page.getByText('这个条码还没入过库').waitFor()
  for (let i = 0; i < 4; i++) await scan(code)
  await page.waitForFunction(() => document.querySelector('tbody input[type="number"]')?.value === '4')
  await page.getByText('库存不足').first().waitFor()
  assert.equal(await page.getByRole('button', { name: '确认出库' }).isEnabled(), true, '确认出库按钮应可点击')
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${OUT}/scan-out.png` })

  console.log('8. 整款条码：建档后再扫弹出颜色尺码选择')
  await page.goto(BASE + '/in')
  const whole = `W${STAMP}`
  await scan(whole)
  await page.getByText(`新条码：${whole}`).waitFor()
  await page.getByRole('button', { name: '+ 新款' }).click()
  await page.getByPlaceholder('名称，如：男士牛仔裤（必填）').fill('整款T恤')
  await page.getByRole('button', { name: '白色', exact: true }).click()
  await page.getByRole('button', { name: 'M', exact: true }).click()
  await page.getByText('这个条码不分颜色尺码').click()
  await page.getByRole('button', { name: '确定' }).click()
  await page.getByText('选择颜色尺码：').waitFor()
  await page.getByRole('button', { name: '白色 / M' }).click()
  await scan(whole)
  await page.getByText('选择颜色尺码：').waitFor()
  await page.getByRole('button', { name: '白色 / M' }).click()
  await page.waitForFunction(() => document.querySelector('tbody input[type="number"]')?.value === '2')

  console.log('8b. 改完数量后直接扫码：条码不会打进数量框')
  await page.keyboard.press('Escape').catch(() => {})
  const qtyBox = qtyInputs().first()
  const before = await qtyBox.inputValue()
  await qtyBox.click()
  await qtyBox.press('End')
  await page.keyboard.type(code, { delay: 4 })
  await page.keyboard.press('Enter')
  await page.waitForTimeout(800)
  const values = await qtyInputs().evaluateAll((els) => els.map((e) => e.value))
  assert.ok(values.every((v) => v.length <= 4), `数量框被条码污染：${values.join(',')}`)
  assert.ok(values.includes(before) || values.includes(String(Number(before) + 1)), `数量异常：${values.join(',')}`)

  console.log('9. 查库存：点数字盘点改为 5，全部门店不可改')
  const skuId = (await (await page.request.get(`${BASE}/api/scan/${code}`)).json()).sku.id
  await page.goto(BASE + '/stock')
  await page.getByPlaceholder('输入款号、名称、品牌，或直接扫条码').fill(code)
  await page.getByRole('button', { name: '搜索' }).click()
  await page.getByTestId(`cell-${skuId}`).click()
  await page.getByText('盘点：改成实际数量').waitFor()
  await page.locator('input[type="number"]').fill('5')
  await page.getByRole('button', { name: '确认改为 5 件' }).click()
  await page.waitForFunction((id) => document.querySelector(`[data-testid="cell-${id}"]`)?.textContent === '5', skuId)
  const searchBox = page.getByPlaceholder('输入款号、名称、品牌，或直接扫条码')
  await searchBox.click()
  await page.keyboard.type(code, { delay: 4 }); await page.keyboard.press('Enter')
  await page.getByTestId(`cell-${skuId}`).waitFor()
  await page.keyboard.type(code, { delay: 4 }); await page.keyboard.press('Enter')
  await page.waitForTimeout(500)
  assert.equal(await page.getByTestId(`cell-${skuId}`).count(), 1, '连续扫两次条码搜索应仍能找到')
  await page.getByRole('button', { name: '全部门店' }).click()
  await page.getByTestId(`cell-${skuId}`).click()
  assert.equal(await page.getByText('盘点：改成实际数量').isVisible(), false)
  await page.keyboard.press('Escape')

  console.log('10. 记录：盘点调整可见，作废进货单后不能再作废')
  await page.goto(BASE + '/records')
  await page.locator('tbody').getByText('盘点调整').first().waitFor()
  await page.getByRole('cell', { name: '进货入库' }).first().click()
  await page.getByRole('button', { name: '作废这张单' }).click()
  await page.getByRole('button', { name: '确认作废' }).click()
  await page.getByText('已作废').first().waitFor()
  assert.equal(await page.getByRole('button', { name: '作废这张单' }).count(), 0)
  await page.screenshot({ path: `${OUT}/records.png` })

  console.log('10b. 款太多时提示只显示前 100 款')
  for (let i = 0; i < 101; i++) await page.request.post(`${BASE}/api/products`, { data: { brand_name: `批量牌${STAMP}`, name: `批量款${i}` } })
  await page.goto(BASE + '/stock')
  await page.getByText(/只显示前 100 款/).waitFor()
  await page.goto(BASE + '/catalog')
  await page.locator('tbody tr').first().waitFor()

  console.log('11. 商品资料：绑第二个条码后扫码可识别；有记录的颜色尺码不能删')
  const productId = (await (await page.request.get(`${BASE}/api/scan/${code}`)).json()).sku.product_id
  await page.goto(`${BASE}/catalog/${productId}`)
  const second = `S${STAMP}`
  await page.getByPlaceholder('扫码或输入新条码').fill(second)
  await page.locator('select').last().selectOption({ label: '黑色 / XL' })
  await page.getByRole('button', { name: '绑定条码' }).click()
  await page.getByText(second).waitFor()
  const resolved = await (await page.request.get(`${BASE}/api/scan/${second}`)).json()
  assert.equal(resolved.type, 'sku')
  assert.equal(resolved.sku.size, 'XL')
  await page.locator('tbody tr').first().getByRole('button').last().click()
  await page.getByRole('button', { name: '删除', exact: true }).last().click()
  await page.getByText('只能停用').waitFor()

  console.log('12. 设置：立即备份；停用当前门店后自动换到其他启用门店')
  await page.goto(BASE + '/settings')
  await page.getByRole('button', { name: '立即备份' }).click()
  await page.getByText(/已备份：/).waitFor()
  const row = page.locator('div.rounded-xl', { hasText: storeName })
  await row.getByRole('button', { name: '停用' }).click()
  await page.getByRole('button', { name: '停用', exact: true }).last().click()
  // 停用当前门店后自动换到第一家启用的门店（没有启用门店时显示添加门店）
  await page.waitForFunction((name) => !document.querySelector('header')?.textContent?.includes(name) || document.body.textContent.includes('还没有门店'), storeName)

  console.log('13. 新电脑第一次打开：不弹门店选择，直接进入第一家门店')
  const fresh = await browser.newPage({ viewport: { width: 1366, height: 900 } })
  const all = await (await fresh.request.get(`${BASE}/api/stores`)).json()
  await fresh.goto(BASE + '/')
  await fresh.getByText('扫码入库').first().waitFor()
  await fresh.locator('header').getByText(all[0].name).waitFor()
  assert.equal(await fresh.getByText('请选择这台电脑所在的门店').count(), 0)
  await fresh.close()

  console.log('14. 首页搜索：点格子加入出库清单，去出库页确认')
  const homeStore = await (await page.request.post(`${BASE}/api/stores`, { data: { name: `首页店-${STAMP}` } })).json()
  const hcode = `H${STAMP}`
  const hreg = await (await page.request.post(`${BASE}/api/scan/register`, { data: { code: hcode, brand_name: 'E2E牌', product_name: '首页款', color: '白色', size: 'S', whole_product: false } })).json()
  const hsku = hreg.sku.id
  await page.request.post(`${BASE}/api/batches`, { data: { store_id: homeStore.id, kind: 'in', items: [{ sku_id: hsku, qty: 5 }] } })
  await page.goto(BASE + '/')
  await page.waitForLoadState('networkidle')
  await page.evaluate((id) => localStorage.setItem('clothing.storeId', String(id)), homeStore.id)
  await page.reload()
  await page.locator('header').getByText(homeStore.name).waitFor()
  const homeSearch = page.getByPlaceholder('输入款号、名称，或直接扫条码')
  await homeSearch.waitFor()
  await page.waitForFunction(() => document.activeElement?.getAttribute('placeholder') === '输入款号、名称，或直接扫条码')
  await page.keyboard.type(hcode, { delay: 4 }); await page.keyboard.press('Enter')
  await page.getByTestId(`cell-${hsku}`).waitFor()
  await page.keyboard.type(hcode, { delay: 4 }); await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  assert.equal(await page.getByTestId(`cell-${hsku}`).count(), 1, '首页连续扫两次仍应找到')
  await page.getByTestId(`cell-${hsku}`).click()
  await page.getByTestId(`cell-${hsku}`).click()
  await page.getByText('出库清单：2 件').waitFor()
  const stockNow = await (await page.request.get(`${BASE}/api/stock/sku/${hsku}?store_id=${homeStore.id}`)).json()
  assert.equal(stockNow.qty, 5, '首页点格子不应扣库存')
  await page.getByRole('button', { name: '去确认出库 →' }).click()
  await page.getByText(/扫码出库 · /).waitFor()
  await page.waitForFunction(() => document.querySelector('tbody input[type="number"]')?.value === '2')
  await scan(hcode)
  await page.waitForFunction(() => document.querySelector('tbody input[type="number"]')?.value === '3')
  await page.getByRole('button', { name: '确认出库' }).click()
  await page.getByText(/已出库 3 件/).first().waitFor()
  await page.goto(BASE + '/')
  await homeSearch.waitFor()
  assert.equal(await page.getByText(/出库清单：/).count(), 0, '确认后提示条应消失')
  await homeSearch.fill(hcode); await homeSearch.press('Enter')
  await page.getByTestId(`cell-${hsku}`).click()
  await page.getByText('出库清单：1 件').waitFor()
  const others = (await (await page.request.get(`${BASE}/api/stores`)).json()).filter((s) => s.id !== homeStore.id)
  await page.locator('header button').last().click()
  await page.getByRole('dialog').getByRole('button', { name: others[0].name }).click()
  await page.locator('header').getByText(others[0].name).waitFor()
  await page.waitForTimeout(300)
  assert.equal(await page.getByText(/出库清单：/).count(), 0, '换门店后不应显示别家店的清单')
  await page.screenshot({ path: `${OUT}/home-search.png` })

  assert.deepEqual(errors, [], '页面有脚本错误：' + errors.join('\n'))
  console.log('\n界面主流程全部通过')
} catch (err) {
  await page.screenshot({ path: `${OUT}/e2e-failure.png` }).catch(() => {})
  console.error('\n界面测试失败：', err)
  process.exitCode = 1
} finally {
  await browser.close()
}
