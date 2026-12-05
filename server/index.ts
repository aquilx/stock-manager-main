import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createReadStream } from 'node:fs'
import { db } from './appdb'
import { DATA_DIR } from './db'
import { Router, handleError, sendJson, type Ctx } from './http'
import { registerInventoryRoutes } from './routes/inventory'
import { registerStockRoutes } from './routes/stock'
import { registerSettingsRoutes } from './routes/settings'
import { startAutoBackupLoop } from './backup'

const VERSION = '2.0.0'
const PORT = Number(process.env.PORT || 8787)
const HOST = process.env.HOST || '127.0.0.1'
const startedAt = Date.now()
const distDir = path.join(process.cwd(), 'dist')

const router = new Router()
router.get('/api/health', (ctx) => {
  sendJson(ctx.res, { ok: true, version: VERSION, uptime: Math.floor((Date.now() - startedAt) / 1000), time: new Date().toISOString() })
})
registerInventoryRoutes(router)
registerStockRoutes(router)
registerSettingsRoutes(router)

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

const APP_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "font-src 'self' data:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ')

function serveSpa(req: http.IncomingMessage, res: http.ServerResponse, pathname: string): void {
  if (!fs.existsSync(distDir)) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>服装库存管家</title>
      <body style="font-family:system-ui;padding:40px;line-height:1.8">
      <h2>服装库存管家 API 已启动</h2>
      <p>请先执行 <code>pnpm build</code> 生成前端页面，再访问本地址。</p></body></html>`)
    return
  }
  const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '')
  let file = path.join(distDir, safePath)
  if (!file.startsWith(distDir)) file = path.join(distDir, 'index.html')
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(distDir, 'index.html')
  const isHtml = file.endsWith('.html')
  const stat = fs.statSync(file)
  const headers: http.OutgoingHttpHeaders = {
    'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': isHtml ? 'no-cache' : 'public, max-age=31536000, immutable',
  }
  if (isHtml) headers['Content-Security-Policy'] = APP_CSP
  res.writeHead(200, headers)
  if (req.method === 'HEAD') { res.end(); return }
  createReadStream(file).pipe(res)
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('X-Frame-Options', 'SAMEORIGIN')
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
    // 路由用原始路径匹配，参数只在 Router 里解码一次（条码可能含 / 或 %）
    const rawPath = url.pathname

    const matched = router.match(req.method || 'GET', rawPath)
    if (matched) {
      const ctx: Ctx = { req, res, url, params: matched.params }
      await matched.handler(ctx)
      return
    }
    if (rawPath.startsWith('/api/')) {
      sendJson(res, { error: '接口不存在' }, 404)
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, { error: '方法不允许' }, 405)
      return
    }
    let pathname = rawPath
    try { pathname = decodeURIComponent(rawPath) } catch { /* 非法编码按原样处理 */ }
    serveSpa(req, res, pathname)
  } catch (err) {
    handleError(err, res)
  }
})

server.listen(PORT, HOST, () => {
  console.log(`\n  服装库存管家  →  http://127.0.0.1:${PORT}`)
  if (HOST === '0.0.0.0') {
    const addresses = Object.values(os.networkInterfaces()).flat()
      .filter((item): item is os.NetworkInterfaceInfo => Boolean(item) && item!.family === 'IPv4' && !item!.internal)
      .map((item) => item.address)
    for (const address of addresses) console.log(`  局域网访问    →  http://${address}:${PORT}`)
  }
  console.log(`  数据目录      →  ${DATA_DIR}`)
  if (!fs.existsSync(distDir)) console.log('  尚未构建前端，请先运行 pnpm build')
  console.log('')
  startAutoBackupLoop()
})

function shutdown(): void {
  console.log('\n正在关闭服务...')
  server.close()
  try { db.close() } catch { /* ignore */ }
  setTimeout(() => process.exit(0), 300)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
