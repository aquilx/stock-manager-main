# 服装库存管家 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把「装机管家」改造成多门店、无登录、扫码枪驱动的服装库存软件（入库 / 出库 / 查库存 / 记录 / 商品资料 / 设置）。

**Architecture:** 保留 Node `node:http` 服务、Router、备份、Vite+React 前端与 `src/components/ui.tsx`；删除账户/多租户与全部装机模块。业务逻辑写成接收 `DatabaseSync` 参数的纯服务函数（`server/catalog.ts`、`server/stock.ts`），用内存 SQLite 做 `node:test` 单元测试；路由只做参数解析和校验。前端以"当前门店"上下文（localStorage）+ 扫码清单 reducer（localStorage 持久化）为核心。

**Tech Stack:** React 19 · TypeScript · Vite 6 · Tailwind 4 · React Router 7 · Node 22.13+ `node:sqlite` · Zod · `node:test`（经 tsx 运行）

**Spec:** `docs/superpowers/specs/2026-12-05-clothing-inventory-design.md`

## Global Constraints

- Node ≥ 22.13；不新增运行时依赖。移除 `pdfkit`、`docx`、`@ffmpeg-installer/ffmpeg`（及其 `@types`）。
- 无登录、无账号、无鉴权；不得残留 `/api/auth`、`/api/accounts`、Cookie 逻辑。
- 业务库文件：`data/clothing.db`；不读写旧的 `data/app.db`、`data/accounts.db`。
- 金额一律存整数"分"（`*_cents`），**全部可为 NULL**；任何保存接口在价格缺失时都必须成功。
- 条码一律按字符串处理（去首尾空白，绝不 `Number()`），全局唯一。
- 批次类型固定为：`in`（进货入库）/ `opening`（期初入库）/ `return`（退货入库）/ `out`（出库）/ `adjust`（盘点调整）。中文标签即括号内文字。
- 库存允许为负。
- 门店账号概念不存在；门店由前端每个请求传 `store_id`，服务端校验门店存在且 `status='active'`（读取"全部门店"时 `store_id` 省略或 `all`）。
- 应用名「服装库存管家」；界面全中文；主操作按钮大号。
- "今天"按服务器本地日期（`todayStr()`），首页"进货"只计 `in`。

## Review Focus

1. **扫码枪连续快速扫码**（两次扫码间隔 < 100ms，同一条码）→ 清单数量必须 +2，不丢、不并成一次。测试：Task 5 `scanList` reducer 测试 + Task 6 扫码页按顺序串行处理查询。
2. **条码带空白或前导零**（`" 0069 "`）→ 识别为 `"0069"`，与 `"69"` 是不同条码。测试：Task 2 `resolveBarcode`。
3. **"确认入库"被双击 / 网络重试** → 只生成一张单。测试：Task 3 `commitBatch` 同一 `client_token` 第二次返回同一张单。
4. **浏览器里记住的门店已被停用或删除** → 打开页面时重新弹出门店选择，而不是用旧门店报错。测试：Task 3 停用门店提交被拒（422）；Task 5 `StoreProvider` 校验逻辑 `pickValidStore` 测试。
5. **两台电脑同时给同一个陌生条码建档** → 后到的一方不报错，直接得到已有的绑定结果。测试：Task 2 `registerBarcode` 重复条码返回已有解析结果。

---

### Task 0: 基线快照

项目目前不是 git 仓库。先建仓库并提交原样代码，之后所有删除都可回退。

- [ ] **Step 1:** `git init && git add -A && git commit -m "chore: snapshot pc-build-manager before clothing rewrite"`（`.gitignore` 已忽略 `node_modules`/`data`/`dist`，确认 `git status` 干净）。
- [ ] **Step 2:** `git checkout -b clothing-inventory`

---

### Task 1: 数据库模块与测试脚手架

**Files:**
- Rewrite: `server/db.ts`
- Create: `server/db.test.ts`
- Modify: `package.json`（`"test": "node --import tsx --test \"server/**/*.test.ts\" \"src/**/*.test.ts\""`）

**Interfaces:**
- Produces:
  - `openDatabase(file: string): DatabaseSync` — 设 `journal_mode=WAL`、`foreign_keys=ON`、`busy_timeout=5000`，建表（幂等），写入默认设置。`':memory:'` 用于测试。
  - `export const DATA_DIR: string`（沿用 `DATA_DIR` 环境变量逻辑）、`export const db: DatabaseSync = openDatabase(path.join(DATA_DIR, 'clothing.db'))` — 放在独立文件 `server/appdb.ts`，避免测试导入时创建真实文件。
  - `nowIso(): string`、`todayStr(): string`（沿用现有实现）
  - `getSettingsMap(db): Record<string,string>`、`writeSetting(db, key, value): void`；默认设置仅 `auto_backup_enabled='1'`、`auto_backup_retention='7'`、`last_auto_backup_at=''`。

表结构（列名即接口，后续任务直接使用）：

```sql
stores(id INTEGER PK, name TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL)
brands(id INTEGER PK, name TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL)
products(id INTEGER PK, brand_id INTEGER NOT NULL REFERENCES brands(id), style_no TEXT NOT NULL DEFAULT '', name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '', cost_cents INTEGER, sale_cents INTEGER, notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)
skus(id INTEGER PK, product_id INTEGER NOT NULL REFERENCES products(id), color TEXT NOT NULL, size TEXT NOT NULL,
  cost_cents INTEGER, sale_cents INTEGER, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL, UNIQUE(product_id, color, size))
barcodes(code TEXT PRIMARY KEY, sku_id INTEGER REFERENCES skus(id), product_id INTEGER REFERENCES products(id), created_at TEXT NOT NULL,
  CHECK ((sku_id IS NULL) <> (product_id IS NULL)))
stock(store_id INTEGER NOT NULL REFERENCES stores(id), sku_id INTEGER NOT NULL REFERENCES skus(id), qty INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(store_id, sku_id))
stock_batches(id INTEGER PK, store_id INTEGER NOT NULL REFERENCES stores(id), kind TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
  item_count INTEGER NOT NULL, total_qty INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'done', client_token TEXT UNIQUE,
  voids_batch_id INTEGER, created_at TEXT NOT NULL)
stock_movements(id INTEGER PK, batch_id INTEGER NOT NULL REFERENCES stock_batches(id), store_id INTEGER NOT NULL, sku_id INTEGER NOT NULL REFERENCES skus(id),
  kind TEXT NOT NULL, qty INTEGER NOT NULL, unit_price_cents INTEGER, created_at TEXT NOT NULL)
settings(key TEXT PRIMARY KEY, value TEXT NOT NULL)
```

作废生成的反向单：`kind` 与原单相同、`voids_batch_id` = 原单 id、原单 `status='voided'`。

- [ ] **Step 1: 写失败测试** `server/db.test.ts`：`openDatabase(':memory:')` 后 `sqlite_master` 含上述 9 张表；对同一连接再执行一次建表不报错；`getSettingsMap(db).auto_backup_retention === '7'`；向 `barcodes` 插入 sku_id 与 product_id 同时为空的行抛错。
- [ ] **Step 2:** `pnpm test` → FAIL（`openDatabase` 不存在）。
- [ ] **Step 3:** 重写 `server/db.ts`（删除全部装机表、Proxy、种子数据、`createAccountDatabase`），新增 `server/appdb.ts`。
- [ ] **Step 4:** `pnpm test` → PASS。（此时 `server/index.ts` 等旧文件会编译失败，Task 4 处理；本任务不跑 `typecheck`。）
- [ ] **Step 5:** `git commit -am "feat(db): clothing inventory schema and test harness"`（含新文件 `git add`）。

---

### Task 2: 商品资料服务（品牌 / 款 / 颜色尺码 / 条码）

**Files:**
- Create: `server/catalog.ts`、`server/catalog.test.ts`
- Rewrite: `shared/types.ts`（只保留本项目类型）

**Interfaces:**
- Consumes: `openDatabase`、`nowIso`（Task 1）
- Produces（`shared/types.ts`）：
  - `Store {id,name,status,created_at}`、`Brand {id,name}`
  - `Sku {id,product_id,color,size,cost_cents:number|null,sale_cents:number|null,status}`
  - `Product {id,brand_id,brand_name,style_no,name,category,cost_cents:number|null,sale_cents:number|null,notes,status}`
  - `ProductDetail = Product & {skus: Sku[]; barcodes: {code:string; sku_id:number|null}[]}`
  - `SkuView = Sku & {product_name,style_no,brand_name, price_cents:number|null}`（`price_cents` = sku.sale_cents ?? product.sale_cents）
  - `ScanResult = {type:'sku'; sku: SkuView} | {type:'product'; product: ProductDetail} | {type:'unknown'; code: string}`
  - `BatchKind = 'in'|'opening'|'return'|'out'|'adjust'`，`BATCH_KIND_LABEL: Record<BatchKind,string>`
  - `COMMON_SIZES = ['S','M','L','XL','XXL','XXXL','均码','26','27','28','29','30','31','32','33','34','35','36']`
- Produces（`server/catalog.ts`，全部首参 `db: DatabaseSync`，错误抛 `HttpError`）：
  - `listStores(db, includeInactive?: boolean): Store[]`、`createStore(db, name): Store`、`updateStore(db, id, {name?, status?}): Store`、`requireActiveStore(db, id: number): Store`（不存在或停用 → `HttpError(422,'门店不存在或已停用')`）
  - `listBrands(db): Brand[]`、`ensureBrand(db, name: string): Brand`（按名称查找或创建，名称去空白）
  - `searchProducts(db, {q?, brand_id?, includeInactive?}): Product[]`（q 匹配款号、名称、品牌名、或任一条码完全相等）
  - `getProduct(db, id): ProductDetail`、`createProduct(db, {brand_id, name, style_no?, category?, cost_cents?, sale_cents?, notes?}): ProductDetail`、`updateProduct(db, id, patch): ProductDetail`、`deleteProduct(db, id): void`
  - `ensureSku(db, product_id, color, size, prices?): Sku`（已存在则返回）、`updateSku(db, id, patch): Sku`、`deleteSku(db, id): void`
  - `addBarcode(db, code, target: {sku_id} | {product_id}): void`、`removeBarcode(db, code): void`
  - `normalizeCode(raw: string): string`（trim）
  - `resolveBarcode(db, raw: string): ScanResult`
  - `registerBarcode(db, input: RegisterInput): ScanResult`，`RegisterInput = {code; brand_name; product_id?: number; product_name?: string; style_no?: string; color: string; size: string; cost_cents?: number|null; sale_cents?: number|null; whole_product: boolean}` — 事务内：`ensureBrand` →（`product_id` 或新建款）→ `ensureSku` → 绑条码到 SKU 或款 → 返回 `resolveBarcode`。

- [ ] **Step 1: 写失败测试** `server/catalog.test.ts`（每个测试用新的 `:memory:` 库）：
  - `registerBarcode` 不带价格 → 成功，`resolveBarcode('6901')` 为 `{type:'sku'}`，`sku.color==='蓝色'`、`sku.size==='32'`、`price_cents===null`
  - `whole_product: true` → `resolveBarcode` 为 `{type:'product'}`，`product.skus` 含刚建的颜色尺码
  - `resolveBarcode(' 0069 ')` 命中 `'0069'`；`resolveBarcode('69')` 为 `{type:'unknown', code:'69'}`
  - 同一条码第二次 `registerBarcode`（不同颜色）→ 不抛错，返回第一次的绑定结果，SKU 数不变
  - 同款同颜色尺码 `ensureSku` 两次返回同一 id
  - 有 `stock_movements` 引用的 SKU，`deleteSku` 抛 `HttpError` 409，消息含"停用"；无引用可删除
  - `searchProducts(db,{q:'6901'})` 能按条码找到款；停用款默认不返回
  - `requireActiveStore` 对停用门店抛 422
- [ ] **Step 2:** `pnpm test` → FAIL。
- [ ] **Step 3:** 实现 `shared/types.ts` 与 `server/catalog.ts`。
- [ ] **Step 4:** `pnpm test` → PASS。
- [ ] **Step 5:** commit `feat(catalog): brands, products, skus and barcode resolution`。

---

### Task 3: 库存服务（单据 / 作废 / 盘点 / 查询 / 今日统计）

**Files:**
- Create: `server/stock.ts`、`server/stock.test.ts`
- Modify: `shared/types.ts`

**Interfaces:**
- Consumes: Task 1、Task 2（`requireActiveStore`）
- Produces（types）：
  - `BatchItemInput {sku_id:number; qty:number; unit_price_cents?:number|null}`
  - `Batch {id,store_id,store_name,kind,note,item_count,total_qty,status:'done'|'voided',voids_batch_id:number|null,created_at}`
  - `BatchDetail = Batch & {items: (SkuView & {qty:number; unit_price_cents:number|null})[]}`
  - `StockCell {sku_id,color,size,qty, by_store?: {store_id:number; qty:number}[]}`
  - `ProductStock {product: Product; colors: string[]; sizes: string[]; cells: StockCell[]; total: number}`
  - `TodaySummary {in:number; out:number; return:number}`（件数）
- Produces（`server/stock.ts`）：
  - `commitBatch(db, {store_id, kind: Exclude<BatchKind,'adjust'>, items: BatchItemInput[], note?, client_token?}): BatchDetail` — 校验门店；items 非空、qty 为正整数；同 sku 合并；出库 qty 记负；同 `client_token` 已存在 → 直接返回那张单。单事务写 `stock_batches` + `stock_movements` + `stock` upsert。
  - `voidBatch(db, id): BatchDetail` — 已作废或本身是作废单 → 409 `'这张单已经作废'`；生成反向流水，不受后续单据阻止。
  - `adjustStock(db, {store_id, sku_id, actual_qty: number}): BatchDetail | null` — 差额为 0 返回 null；否则生成 `kind='adjust'` 单，movement qty = 差额（可负），`total_qty` = 差额绝对值。
  - `listBatches(db, {store_id?, kind?, from?, to?, page=1, pageSize=30}): {items: Batch[]; total: number}`（日期为 `YYYY-MM-DD`，含当天）
  - `getBatch(db, id): BatchDetail`
  - `queryStock(db, {store_id?: number, q?: string}): ProductStock[]` — 按款分组；包含该款所有启用的 SKU（qty 0 也列出）以及有库存的停用 SKU；`store_id` 省略时 qty 为全部门店之和并带 `by_store`；尺码按 `COMMON_SIZES` 顺序，其余按字母序排在后面。
  - `todaySummary(db, store_id?: number): TodaySummary` — 只统计 `status='done'` 且非作废单的当天单据；`in` 仅 `kind='in'`。

- [ ] **Step 1: 写失败测试** `server/stock.test.ts`：
  - 进货 3 件后 `queryStock` 该格为 3；出库 5 件后为 -2（允许负数）
  - items 里同一 sku 出现两次（2 + 1）→ 一行 movement、qty 3
  - 同一 `client_token` 提交两次 → 返回相同 `id`，库存只加一次
  - 向停用门店提交 → 抛 422
  - `voidBatch` 后库存回到原值、原单 `status==='voided'`；再次作废抛 409
  - 先进货 5、再出库 3、再作废进货单 → 库存 -3，作废成功
  - `adjustStock(actual_qty: 10)` 当前 7 → 生成 adjust 单 movement +3；再调到 10 返回 null
  - 两个门店各进货，`queryStock({})` 合计正确，`by_store` 两项；`queryStock({store_id:A})` 只含 A 的数量
  - `todaySummary`：进货 3、期初 10、退货 1、出库 2、作废一张出库 1 → `{in:3, out:2, return:1}`
  - `listBatches({kind:'return'})` 只返回退货单
- [ ] **Step 2:** `pnpm test` → FAIL。
- [ ] **Step 3:** 实现。
- [ ] **Step 4:** `pnpm test` → PASS。
- [ ] **Step 5:** commit `feat(stock): batches, void, adjust, stock query and daily summary`。

---

### Task 4: 服务端接入与清理

**Files:**
- Create: `server/routes/inventory.ts`（门店、品牌、款、SKU、条码、扫码）、`server/routes/stock.ts`（单据、盘点、库存、今日统计）
- Rewrite: `server/index.ts`（无鉴权）、`server/backup.ts`（单库）、`server/routes/settings.ts`（仅保留设置读写 + 备份）、`scripts/api-smoke.mjs`
- Delete: `server/accounts.ts`、`server/context.ts`、`server/helpers.ts`、`server/pdf.ts`、`server/word.ts`、`server/video.ts`、`server/services/`、`server/routes/{customers,dashboard,orders,parts,reports,services,staff,templates}.ts`、`scripts/reset-password.mjs`

**Interfaces:**
- Consumes: Task 2、Task 3 的全部服务函数；`db` 来自 `server/appdb.ts`
- Produces（HTTP，请求体用 Zod 校验，价格字段 `z.number().int().nullable().optional()`）：

| 方法 路径 | 服务函数 |
| --- | --- |
| `GET /api/stores?all=1` · `POST /api/stores` · `PUT /api/stores/:id` | `listStores` / `createStore` / `updateStore` |
| `GET /api/brands` | `listBrands` |
| `GET /api/products?q=&brand_id=&all=1` · `GET/PUT/DELETE /api/products/:id` · `POST /api/products` | catalog |
| `POST /api/products/:id/skus` · `PUT/DELETE /api/skus/:id` | `ensureSku` / `updateSku` / `deleteSku` |
| `POST /api/barcodes` `{code, sku_id?, product_id?}` · `DELETE /api/barcodes/:code` | `addBarcode` / `removeBarcode` |
| `GET /api/scan/:code` → `ScanResult` · `POST /api/scan/register` | `resolveBarcode` / `registerBarcode` |
| `POST /api/batches` · `GET /api/batches?store_id=&kind=&from=&to=&page=` · `GET /api/batches/:id` · `POST /api/batches/:id/void` | stock |
| `POST /api/stock/adjust` · `GET /api/stock?store_id=&q=` · `GET /api/summary/today?store_id=` | stock |
| `GET /api/health` · `GET/PUT /api/settings` · `GET /api/backup` · `POST /api/backup/run` | 保留 |

`store_id` 查询参数为空或 `all` 表示全部门店。`/uploads` 与 SPA 静态服务中与媒体相关的分支删除，SPA 与 CSP 保留。启动日志改为「服装库存管家」。

- [ ] **Step 1: 重写 `scripts/api-smoke.mjs`**（删除登录逻辑；结束时清理自己创建的数据不需要——用 `DATA_DIR` 临时目录启动）：建门店 → `register` 陌生条码（无价格）→ `scan` 命中 → 进货 2 → 出库 3 → `GET /api/stock` 该格 -1 → 同 `client_token` 重复提交只 1 张 → 作废出库单 → 盘点到 5 → `summary/today` 数值 → `GET /api/auth/status` 返回 404。
- [ ] **Step 2:** 用临时数据目录启动并运行：`DATA_DIR=$(mktemp -d) PORT=8799 pnpm start &`，然后 `BASE_URL=http://127.0.0.1:8799 pnpm test:api` → FAIL（路由不存在）。
- [ ] **Step 3:** 实现路由、改写 index/backup/settings，删除列出的文件。
- [ ] **Step 4:** 重跑 Step 2 → PASS；`pnpm test` 仍 PASS；`npx tsc --noEmit -p tsconfig.json` 中 `server/`、`shared/` 无错误（前端错误留给 Task 5）。
- [ ] **Step 5:** commit `feat(server): inventory API without auth; remove pc-build modules`。

---

### Task 5: 前端骨架（门店上下文、布局、首页、扫码清单）

**Files:**
- Rewrite: `src/lib/api.ts`、`src/App.tsx`、`src/components/Layout.tsx`、`src/lib/hooks.ts`（`useDocTitle` 改名）、`index.html`（标题/描述）、`public/manifest.webmanifest`
- Create: `src/lib/store.tsx`、`src/lib/store.test.ts`、`src/lib/scanList.ts`、`src/lib/scanList.test.ts`、`src/lib/beep.ts`、`src/components/StorePicker.tsx`、`src/pages/Home.tsx`
- Delete: `src/components/{AuthGate,CustomerForm,CustomerSelect,FollowUpCard,OrderCard,SignaturePad,badges}.tsx`、`src/lib/media.ts`、`src/pages/` 下除 `NotFound.tsx` 外全部旧页面（`Settings.tsx` 在 Task 8 重写，可先删）

**Interfaces:**
- Consumes: Task 4 HTTP 接口；`shared/types.ts`
- Produces:
  - `api`：`api.stores.list/create/update`、`api.brands.list`、`api.products.search/get/create/update/remove`、`api.skus.create(productId, {color,size,cost_cents?,sale_cents?})/update/remove`、`api.barcodes.add/remove`、`api.scan.resolve(code)/register(input)`、`api.batches.commit/list/get/void`、`api.stock.query({store_id?, q?})/adjust`、`api.summary.today(store_id?)`、`api.settings.get/update`、`api.backup.run()`；`errorMessage(err)` 保留。
  - `pickValidStore(saved: number|null, stores: Store[]): number|null`（saved 不在启用门店中 → null；只有一家启用门店且 saved 为 null → 该店 id）
  - `StoreProvider` / `useCurrentStore(): {store: Store|null; stores: Store[]; setStoreId(id: number): void; reloadStores(): void}`，localStorage 键 `clothing.storeId`；`store` 为 null 时 Layout 弹出全屏门店选择（没有任何门店时显示"先添加门店"表单）。
  - `scanList.ts`：`ScanLine {sku: SkuView; qty: number; unit_price_cents: number|null}`；`scanListReducer(state: ScanLine[], action: {type:'add'; sku: SkuView} | {type:'setQty'; sku_id: number; qty: number} | {type:'remove'; sku_id: number} | {type:'setPrice'; sku_id: number; cents: number|null} | {type:'clear'}): ScanLine[]`（add 已有则 +1 并移到最前；setQty ≤ 0 删除行）；`loadScanList(key): ScanLine[]` / `saveScanList(key, lines)`，键 `clothing.scan.<mode>.<storeId>`。
  - `beep(kind: 'ok' | 'error' | 'attention'): void`（Web Audio 生成，ok 短高音，error 两声低音）。
  - 导航：首页 `/`、入库 `/in`、出库 `/out`、库存 `/stock`、记录 `/records`、商品资料 `/catalog`、设置 `/settings`。顶栏右侧大字「当前门店：X ▾」打开 `StorePicker`。
  - 首页：三个大按钮（进入 `/in`、`/out`、`/stock`），下方「今天：进货 N 件 · 出库 N 件 · 退货 N 件」（当前门店），再下方小号链接 记录 / 商品资料 / 设置。

- [ ] **Step 1: 写失败测试** `src/lib/scanList.test.ts`：连续两次 `add` 同一 sku → 一行 qty 2；`add` A、B、A → A 在第一行 qty 2；`setQty(0)` 删除行；`clear` 为空。`src/lib/store.test.ts`：`pickValidStore(3, [启用 1,2])===null`；`pickValidStore(null,[启用 1])===1`；`pickValidStore(2,[启用1, 停用2])===null`。
- [ ] **Step 2:** `pnpm test` → FAIL。
- [ ] **Step 3:** 实现上述文件，`App.tsx` 路由先指向 Home 和占位页（后续任务替换）。
- [ ] **Step 4:** `pnpm test` PASS；`pnpm build` 成功；`pnpm start` 后浏览器打开：首次无门店 → 添加门店"一店" → 首页显示三个大按钮和今天统计；刷新后仍是"一店"。
- [ ] **Step 5:** commit `feat(web): store context, layout, home and scan list state`。

---

### Task 6: 扫码入库 / 出库页

**Files:**
- Create: `src/pages/Scan.tsx`（`mode: 'in' | 'out'` 属性；`/in` 与 `/out` 共用）、`src/components/BarcodeInput.tsx`、`src/components/RegisterDialog.tsx`、`src/components/PickSkuDialog.tsx`、`src/components/ProductPicker.tsx`

**Interfaces:**
- Consumes: Task 5 的 `api`、`useCurrentStore`、`scanListReducer`/`loadScanList`/`saveScanList`、`beep`、`COMMON_SIZES`
- Produces:
  - `BarcodeInput({onScan(code: string): void; disabled?: boolean})` — 大号输入框，回车触发 `onScan(normalized)` 并清空；`disabled` 为假时，失焦 300ms 后若页面没有打开的对话框则自动重新聚焦。
  - `RegisterDialog({code, onDone(result: ScanResult): void, onCancel})` — 字段与默认值按 spec §6.4：品牌（可输入新品牌，默认 localStorage `clothing.lastBrand`）、款（搜索已有或新建，默认 `clothing.lastProductId`）、颜色（常用颜色按钮 + 该款已有颜色在前 + 输入）、尺码（`COMMON_SIZES` 按钮 + 输入）、进价/售价（可空）、开关「这个条码不分颜色尺码（整款共用）」。提交调用 `api.scan.register`。
  - `PickSkuDialog({product: ProductDetail, allowCreate: boolean, onPick(sku: SkuView), onCancel})` — 颜色按钮 → 尺码按钮；`allowCreate` 时可新增颜色/尺码（`api.skus.create`）。
  - `ProductPicker` — 「没有条码？手动选商品」：搜索款 → `PickSkuDialog`；入库模式可新建款。

页面行为（spec §6.4）：
- 扫码查询**串行队列**：`onScan` 把 code 入队，逐个 `await api.scan.resolve`，保证顺序与计数（Review Focus 1）。对话框打开期间新扫到的码继续排队，对话框关闭后再处理。
- `sku` → `add` + `beep('ok')` + 顶部「✔ 已加入：品牌 名称 颜色 / 尺码 ×N」。
- `product` → `PickSkuDialog`（入库可新建，出库不可）。
- `unknown`：入库 → `beep('attention')` + `RegisterDialog`；出库 → `beep('error')` + 红色大字「这个条码还没入过库，请先入库」。
- 入库模式两个互斥大开关「期初入库」「退货」：退货时标题改为「退货入库」，主色改蓝；提交成功后开关复位。出库主色橙，入库绿。
- 出库模式每行显示当前门店库存（`api.stock.query` 结果缓存或随 `resolve` 后单独查询），`qty > 库存` 标红「库存不足」；确认时有不足行则二次确认。出库行可填实际售价（默认 `sku.price_cents`）。
- 「确认入库/出库」：生成 `client_token = crypto.randomUUID()`（同一次提交重试复用），按钮提交中禁用；成功后 `clear`、`beep('ok')`、提示「已入库 N 件」。
- 清单随变更 `saveScanList`；挂载时 `loadScanList` 恢复；清单非空时 `beforeunload` 与路由离开都提醒。

- [ ] **Step 1:** 实现组件与页面。
- [ ] **Step 2:** `pnpm build` 成功。
- [ ] **Step 3: 手动验证**（`pnpm start`，在入库页的输入框里用键盘模拟扫码：输入条码后回车）：陌生码 `6901` → 建档窗，不填价格确定 → 清单 1 件；再"扫" `6901` 两次快速回车 → 数量 3；整款码建档后再扫 → 弹颜色尺码选择；刷新页面清单仍在；确认入库 → 首页进货数 +3；出库页扫 `6901` 4 次 → 行标红；扫未知码 → 红色提示；双击确认按钮 → 记录页只有一张单。
- [ ] **Step 4:** 更新 `scripts/e2e.mjs`（Playwright Core + 本机 Edge，沿用现有启动方式）：覆盖"陌生码建档 → 连扫 → 确认入库 → 首页数字"主流程，`pnpm test:ui` PASS。
- [ ] **Step 5:** commit `feat(web): scan-driven stock in/out with barcode registration`。

---

### Task 7: 查库存（含盘点）与记录页

**Files:**
- Create: `src/pages/Stock.tsx`、`src/components/StockGrid.tsx`、`src/pages/Records.tsx`

**Interfaces:**
- Consumes: `api.stock.query/adjust`、`api.batches.list/get/void`、`useCurrentStore`、`BATCH_KIND_LABEL`
- Produces:
  - `StockGrid({data: ProductStock; editable: boolean; onAdjust(sku_id: number, actual: number): void})` — 行=颜色、列=尺码，0 浅灰、负数红色；`editable` 时点数字弹出数字输入（二次确认）。
  - 库存页：搜索框（输入或扫条码，回车搜索）+ 门店切换「当前门店 / 全部门店」；全部门店时不可编辑，单元格悬停/点击显示各店数量。
  - 记录页：筛选（日期范围默认最近 7 天、类型、门店默认当前，可选全部），分页列表（时间、门店、类型标签、件数、已作废标记），点开抽屉显示明细；「作废这张单」二次确认，成功后刷新。作废单显示为「作废 #原单号」。

- [ ] **Step 1:** 实现。
- [ ] **Step 2:** `pnpm build` 成功。
- [ ] **Step 3: 手动验证：** 库存页看到上一任务录入的款为颜色×尺码表；把 -1 改成 5 → 记录页出现「盘点调整」；切"全部门店"不能改；作废一张进货单 → 库存回退，该单显示已作废，再点作废按钮不可用。
- [ ] **Step 4:** commit `feat(web): stock grid with stocktake adjust and batch records`。

---

### Task 8: 商品资料与设置页

**Files:**
- Create: `src/pages/Catalog.tsx`、`src/pages/ProductDetail.tsx`（路由 `/catalog/:id`）
- Rewrite: `src/pages/Settings.tsx`

**Interfaces:**
- Consumes: `api.products.*`、`api.skus.*`、`api.barcodes.*`、`api.brands.list`、`api.stores.*`、`api.settings.*`、`api.backup.run`
- Produces:
  - 商品资料：品牌筛选 + 搜索 + 「显示已停用」；款列表（品牌、款号、名称、颜色尺码数）。新建款。
  - 款详情：编辑款信息与默认价格；颜色尺码表（价格覆盖、启用/停用、删除——服务端 409 时提示"已有出入库记录，只能停用"）；条码列表（绑到某颜色尺码或「整款」，添加/删除）；停用/删除款。
  - 设置：门店列表（新增、改名、停用/启用）；备份（立即备份、自动备份开关、保留份数、上次备份时间、`GET /api/backup` 下载）。

- [ ] **Step 1:** 实现。
- [ ] **Step 2:** `pnpm build` 成功。
- [ ] **Step 3: 手动验证：** 给已有款加第二个条码并换绑 → 扫码页扫新码能识别；删除有记录的颜色尺码 → 中文提示只能停用；停用"一店" → 刷新后弹出门店选择（Review Focus 4）；立即备份生成 zip。
- [ ] **Step 4:** commit `feat(web): catalog management and settings`。

---

### Task 9: 启动脚本、依赖清理、命名与使用说明

**Files:**
- Modify: `启动装机管家.bat` → 重命名为 `启动服装库存.bat`、`package.json`（name `clothing-inventory`、description、移除依赖与 `reset-password` 脚本）、`.env.example`、`README.md`、`开发文档.md`（替换为简短的新版说明或删除）、`scripts/allow-lan-firewall.ps1`（文案）
- Create: `使用说明.md`
- Delete: `docs/screenshots/`（旧装机截图）

**Interfaces:** 无新增代码接口。

- [ ] **Step 1:** `.bat`：
  - `set HOST=0.0.0.0` 后启动；去掉 `Account:` 行，改为提示「其他店电脑请在浏览器输入下方"局域网访问"地址」。
  - 启动 node 前为当前控制台关闭快速编辑模式：通过 `powershell -NoProfile -Command` 调用 `kernel32` 的 `GetStdHandle(-10)` / `GetConsoleMode` / `SetConsoleMode`，清除 `ENABLE_QUICK_EDIT_MODE (0x40)`，并保留 `ENABLE_EXTENDED_FLAGS (0x80)`。注意必须作用于 **bat 所在的控制台**（powershell 继承同一控制台，可行）。
  - 保留"已在运行则只打开浏览器"的逻辑。
  - 文件保存为 ANSI/GBK 或只用英文提示，避免 cmd 乱码（现有脚本就是全英文，保持）。
- [ ] **Step 2:** `pnpm remove pdfkit docx @ffmpeg-installer/ffmpeg @types/pdfkit @types/ffmpeg-installer__ffmpeg`；`grep -rn "pdfkit\|docx\|ffmpeg\|装机" server src shared scripts index.html public` 无结果。
- [ ] **Step 3:** 写 `使用说明.md`（给服务员，一页，大白话）：怎么打开（双击启动、别关黑窗口、别在黑窗口里点）、怎么选门店、扫码入库（含期初、退货开关）、扫码出库、陌生条码怎么填、扫错了怎么改（改数量/删行；已确认的去「记录」作废）、怎么改库存数（查库存里点数字）。README 改为新项目简介 + 安装步骤（含 `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` 提示）。
- [ ] **Step 4:** 全量验证：`pnpm install && pnpm typecheck && pnpm test && pnpm build`，临时数据目录下 `pnpm test:api` 与 `pnpm test:ui` 全部 PASS。
- [ ] **Step 5:** commit `chore: launcher, dependency cleanup, naming and staff guide`。
