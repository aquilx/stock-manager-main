# 首页出库清单面板 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 首页右侧常驻出库清单面板，可看、可改、可直接确认出库。

**Architecture:** 把 `src/pages/Scan.tsx` 里的清单状态、持久化、跨标签页同步、库存查询、库存不足确认与提交抽成 hook `useScanList`；出库页改用它（界面不变），首页用它渲染新组件 `OutListPanel`。合计与库存不足判断抽成纯函数以便单测。

**Tech Stack:** 同现有项目（React 19 / Vite 6 / Tailwind 4 / `node:test` / Playwright Core）

**Spec:** `docs/superpowers/specs/2026-12-06-home-out-list-design.md`

## Global Constraints

- 命令统一用 `/opt/homebrew/opt/node@24/bin` 的 Node 与 `npx -y pnpm@10`；e2e 前先跑 `api-smoke.mjs`（第 13 步依赖它建的门店）。
- 首页与出库页共用同一份清单 `scanListKey('out', storeId)`；确认逻辑只有一份（hook）。
- 出库页界面与现有 e2e 第 1–13 步行为不变。
- 首页扫码仍只用于搜索，不加入清单。
- 删除首页底部提示条「出库清单：N 件 · 去确认出库 →」。
- 文案：空清单提示 `在左边查到衣服后，点数字加入出库`；成功 `已出库 N 件（单号 #id）`；链接 `去出库页扫码`。

## Review Focus

1. **首页连点两下「确认出库」** → 只生成一张出库单。测试：Task 2 e2e 双击后 `GET /api/batches?store_id=…&kind=out` 的 `total` 只多 1。
2. **首页库存不足时确认** → 弹一次确认框；点取消不记单、清单保留。测试：Task 2 e2e。
3. **首页确认后** → 左侧该格库存数立即减少，今日统计"出库"随之增加。测试：Task 2 e2e 断言格子数字。
4. **面板有内容时切换门店** → 面板换成新门店自己的清单，确认记到新门店。测试：Task 2 e2e（沿用第 14 步换店断言，改为断言面板为空提示）。
5. **窄窗口（< 1024px）** → 面板排到搜索结果下方，仍能操作。测试：Task 2 Step 4 以 1000px 宽截图核对。

---

### Task 1: 抽出清单 hook，出库页改用

**Files:**
- Create: `src/lib/outList.ts`、Test: `src/lib/outList.test.ts`
- Create: `src/lib/useScanList.ts`
- Modify: `src/pages/Scan.tsx`

**Interfaces:**
- Produces（`outList.ts`，纯函数）：
  - `listTotals(lines: ScanLine[]): { qty: number; amount_cents: number | null }` —— `amount_cents` 仅当每行都有 `unit_price_cents` 时为 Σ qty×价，否则 `null`；空清单 `{ qty: 0, amount_cents: null }`。
  - `findShortLines(lines: ScanLine[], stock: Record<number, number>): ScanLine[]` —— 库存已知且 `qty > stock` 的行。
- Produces（`useScanList.ts`）：
  ```ts
  useScanList(mode: 'in' | 'out', storeId: number): {
    lines: ScanLine[]; dispatch: Dispatch<ScanAction>; restored: boolean; setRestored(v: boolean): void
    stockMap: Record<number, number>; refreshStock(sku: SkuView): Promise<void>
    shortLines: ScanLine[]; totals: { qty: number; amount_cents: number | null }
    submitting: boolean
    submit(kind: Exclude<BatchKind, 'adjust'>): Promise<BatchDetail | null>   // 库存不足先 confirm；取消/空/提交中返回 null；失败抛错
  }
  ```
  包含现有：按 key 恢复、换店重新读取、保存、`storage` 事件同步、`client_token`（清单变化时重置）、出库模式自动查库存。成功后清空清单与 `stockMap`。提示音、toast、成功/错误文案留给页面。

- [ ] **Step 1: 写失败单测** `src/lib/outList.test.ts`：
  - `listTotals([])` → `{ qty: 0, amount_cents: null }`
  - 两行 qty 2 价 15900、qty 1 价 8900 → `{ qty: 3, amount_cents: 40700 }`
  - 其中一行价为 `null` → `amount_cents === null`，`qty === 3`
  - `findShortLines`：库存 `{1: 1, 2: 5}`，行 sku1 qty 2、sku2 qty 5、sku3 qty 9（库存未知）→ 只返回 sku1 行
- [ ] **Step 2:** `npx -y pnpm@10 test` → FAIL（模块不存在）。
- [ ] **Step 3:** 实现 `outList.ts` 与 `useScanList.ts`；`Scan.tsx` 删掉对应状态与逻辑改用 hook（`submit` 外层保留 `setMessage`、`beep`、`toast`、`setInKind('in')`、`setLastSkuId(null)`）。
- [ ] **Step 4:** `tsc --noEmit` 无错；`pnpm test` PASS；构建后临时目录 `api-smoke` + `e2e` 全部通过（证明出库页行为不变）。
- [ ] **Step 5:** commit `refactor(web): extract scan list state and submit into useScanList`

---

### Task 2: 首页右侧出库清单面板

**Files:**
- Create: `src/components/OutListPanel.tsx`
- Modify: `src/pages/Home.tsx`、`scripts/e2e.mjs`、`使用说明.md`（"四、卖货出库"里首页那段改为：右边清单可改数量、删除，点「确认出库」完成）

**Interfaces:**
- Consumes: `useScanList('out', storeId)`、`listTotals`（Task 1）。
- Produces: `OutListPanel({ list, onDone, onAfterAction })` —— `list` 为 `useScanList` 返回值；`onDone(batch)` 首页用来刷新搜索结果与今日统计；`onAfterAction()` 点 + / − / 删除后调用（首页把焦点还给搜索框）。根元素 `data-testid="out-panel"`。

面板内容：标题 `出库清单`；成功提示（绿色 `已出库 N 件（单号 #id）`，清单再变化时消失）；每行 品牌 款名、**颜色 / 尺码**、库存（不足时整行红底并写 `库存不足`）、`减少`/数量输入/`增加`（aria-label 同出库页）、售价输入（`可不填`）、`删除`；空时 `在左边查到衣服后，点数字加入出库`；底部 `共 N 件`（`amount_cents` 非空时追加 `· ¥金额`）、`清空`（confirm）、大按钮 `确认出库`（提交中 `正在提交…`）、链接 `去出库页扫码`。
首页布局：`lg:` 及以上两栏 `grid-cols-[1fr_400px]`，面板 `sticky top-4`；以下单栏，面板在搜索结果之后。首页原 `outCount`、`addToOut` 改为 `list.dispatch({type:'add', sku})`，删除底部提示条与首页自己的 `storage` 监听（hook 已含）。

- [ ] **Step 1: 改 e2e（先失败）**
  - 第 14 步：点格子两次后断言 `out-panel` 内该行数量输入为 `2`、`共 2 件`（替代"出库清单：2 件"）；"去确认出库 →" 改为点 `去出库页扫码`，其后不变；"确认后提示条消失"改为断言面板出现空提示；换店后断言面板为空提示。
  - 第 15 步：所有 `出库清单：N 件` 断言改为面板 `共 N 件`；两标签页结尾断言 `home2` 面板出现空提示。
  - 新增第 16 步 `首页面板改数量并确认出库`：清空当前门店清单；搜 `H<STAMP>`，点格子 1 次 → 面板点 `增加` → 数量 2；读格子当前库存 `before`；双击 `确认出库` → 出现 `已出库 2 件`；`GET /api/batches?store_id=…&kind=out` 的 `total` 比之前只多 1；格子数字变为 `before - 2`。再点格子直到数量超过库存 → 行显示 `库存不足`；点 `确认出库` → 出现确认框，点取消 → 无新单、清单保留。
- [ ] **Step 2:** 构建后在临时目录运行 smoke + e2e → FAIL（找不到 `out-panel`）。
- [ ] **Step 3:** 实现 `OutListPanel`、改 `Home.tsx`、更新使用说明。
- [ ] **Step 4:** `tsc` 无错；`pnpm test` PASS；smoke + e2e 全部通过；截图 1366px 与 1000px 宽首页（清单有 2 行）核对布局。
- [ ] **Step 5:** commit `feat(web): stock-out list panel on home page`
