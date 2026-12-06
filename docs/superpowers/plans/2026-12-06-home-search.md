# 首页搜索 + 点击出库 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 首页顶部加搜索框，显示当前门店颜色 × 尺码表，点格子把该件加入出库清单，底部提示条进入出库页确认。

**Architecture:** 服务端 `StockCell` 增加 `sale_cents`；前端新增纯函数 `cellToSkuView` 把库存格转成清单需要的 `SkuView`；首页复用 `StockGrid`，点击时用 `scanListReducer` 更新并 `saveScanList(scanListKey('out', storeId))` —— 与出库页共用同一份暂存清单。

**Tech Stack:** 同现有项目（React 19 / Vite 6 / Tailwind 4 / Node `node:sqlite` / `node:test` / Playwright Core）

**Spec:** `docs/superpowers/specs/2026-12-06-home-search-design.md`

## Global Constraints

- 命令统一用 `/opt/homebrew/opt/node@24/bin` 的 Node 与 `npx -y pnpm@10`（本机默认 Node 18 不可用）。
- 首页点格子**不得**修改库存（只写出库清单）；「查库存」页不改。
- 只查当前门店；停用的颜色尺码不可点；0 / 负库存可点。
- 扫码搜索不自动加入清单。
- 搜索内容经 `normalizeScan`（NFKC + trim）。
- 清单行价格 = SKU 售价 ?? 款默认售价。

## Review Focus

1. **在首页切换门店** → 底部提示条显示新门店自己的清单件数，点击加入的是新门店的清单。测试：Task 2 e2e「切到二店后提示条消失」。
2. **连续扫两次条码搜索** → 第二次替换搜索内容而不是接在后面。测试：Task 2 e2e 用键盘连扫两次仍能找到。
3. **全角数字搜索**（中文输入法）→ 与半角相同结果。测试：Task 2 复用 `normalizeScan`（已有单测）；e2e 不重复。
4. **点击停用的颜色尺码** → 不加入清单。测试：Task 1 `cellToSkuView` 对停用格返回 null。
5. **先在首页点了，再去出库页扫码** → 两边数量合并到同一行。测试：Task 2 e2e 去出库页后再扫同码，数量 +1。

---

### Task 1: 库存格带售价 + 格子转清单商品

**Files:**
- Modify: `shared/types.ts`（`StockCell` 增加 `sale_cents: number | null`）、`server/stock.ts`（`queryStock` 的 SKU 查询带出 `sale_cents`）
- Modify: `src/lib/skuView.ts`、Test: `src/lib/skuView.test.ts`、`server/stock.test.ts`

**Interfaces:**
- Produces: `cellToSkuView(ps: ProductStock, cell: StockCell): SkuView | null` —— 停用格返回 null；`price_cents = cell.sale_cents ?? ps.product.sale_cents`；`cost_cents: null`。

- [ ] **Step 1: 写失败测试**
  - `server/stock.test.ts` 新增 `queryStock returns sku sale_cents`：`ensureSku(..., { sale_cents: 9900 })` 后 `queryStock` 对应格 `sale_cents === 9900`，另一格为 `null`。
  - `src/lib/skuView.test.ts` 新增：格 `sale_cents: null`、款 `sale_cents: 15900` → `price_cents === 15900`；格 `sale_cents: 9900` → `9900`；`status: 'inactive'` → `null`；返回值 `brand_name/product_name/style_no/color/size/id` 与输入一致。
- [ ] **Step 2:** `npx -y pnpm@10 test` → FAIL（`cellToSkuView` 不存在、`sale_cents` 为 undefined）。
- [ ] **Step 3:** 实现。
- [ ] **Step 4:** `npx -y pnpm@10 test` → 全部 PASS；`tsc --noEmit` 无错误。
- [ ] **Step 5:** commit `feat(stock): stock cells carry sku sale price; cellToSkuView`

---

### Task 2: 首页搜索与点击出库

**Files:**
- Modify: `src/pages/Home.tsx`、`src/components/StockGrid.tsx`（新增可选 `cellTitle?: (cell) => string`，仅用于首页提示"点一下加入出库"；不改现有行为）
- Modify: `scripts/e2e.mjs`、`使用说明.md`（"四、卖货出库"加一段"在首页查到后点一下加入出库"）

**Interfaces:**
- Consumes: `cellToSkuView`（Task 1）；`scanListReducer`、`loadScanList`、`saveScanList`、`scanListKey`（`src/lib/scanList.ts`）；`normalizeScan`（`src/lib/scanDetector.ts`）；`beep`；`api.stock.query`。

页面结构（自上而下）：搜索表单（`autoFocus`，提交后 `select()`，`placeholder="输入款号、名称，或直接扫条码"`）→ 搜索结果（`StockGrid` 列表，`onCellClick` 加入清单；无关键词时不显示结果）→ 三个按钮（高度约现在一半）→ 今日统计 → 底部固定提示条（`出库清单：N 件` + 按钮 `去确认出库 →` 跳 `/out`，N 为清单总件数，0 时不渲染）。点击成功：`beep('ok')` + 结果上方一行 `已加入出库清单：<颜色> / <尺码>`。清单件数在 `store.id` 变化时从 `loadScanList` 重新读取。

- [ ] **Step 1: 写失败 e2e（追加到 `scripts/e2e.mjs` 末尾断言之前）`14. 首页搜索点击出库`：**
  - 新建门店 `首页店-<STAMP>`，用 API 建档条码 `H<STAMP>`（品牌 `E2E牌`、名称 `首页款`、白色/S）并进货 5 件；把该门店设为当前门店（同第 1 步的 localStorage 方式）。
  - 首页搜索框键盘输入 `H<STAMP>` 回车 → 出现 `cell-<skuId>`；再键盘连扫一次同码回车 → 仍只有 1 个 `cell-<skuId>`。
  - 点该格两次 → 页面出现 `出库清单：2 件`；`GET /api/stock?store_id=…` 该格仍为 5（未扣库存）。
  - 点 `去确认出库 →` → 出库页第一行数量 `2`；再在扫码框扫 `H<STAMP>` → 数量 `3`。
  - 点 `确认出库` → 出现 `已出库 3 件`；回首页提示条消失。
  - 切换到另一家门店 → 提示条不显示。
- [ ] **Step 2:** 构建后在临时数据目录运行 e2e → FAIL（找不到首页搜索框）。
- [ ] **Step 3:** 实现 Home 与 StockGrid 改动，更新使用说明。
- [ ] **Step 4:** `tsc` 无错；`pnpm test` PASS；临时目录下 `api-smoke` 与 `e2e` 全部通过；截图首页确认布局。
- [ ] **Step 5:** commit `feat(web): home search with tap-to-add to stock-out list`
