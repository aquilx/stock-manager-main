import { ZipArchive } from 'archiver'
import fs from 'node:fs'
import path from 'node:path'
import { DATA_DIR, getSettingsMap, nowIso, writeSetting } from './db'
import { DB_FILE, db } from './appdb'

export const BACKUP_DIR = process.env.BACKUP_DIR || path.join(path.dirname(DATA_DIR), 'backups')

export interface BackupResult {
  path: string
  name: string
  size: number
  created_at: string
}

function stamp(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

/** 备份 clothing.db，生成可直接恢复的 zip */
export async function createBackupZip(options: { dir?: string; prefix?: string } = {}): Promise<BackupResult> {
  const dir = options.dir ?? path.join(BACKUP_DIR, 'tmp')
  fs.mkdirSync(dir, { recursive: true })
  const created = nowIso()
  const name = `${options.prefix ?? 'clothing-backup'}-${stamp()}.zip`
  const target = path.join(dir, name)

  // 先把 WAL 落盘，避免 zip 里缺少最近写入
  try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)') } catch { /* ignore */ }

  const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c
  const manifest = {
    app: '服装库存管家',
    version: '2.0.0',
    created_at: created,
    counts: { stores: count('stores'), products: count('products'), skus: count('skus'), batches: count('stock_batches') },
    note: '恢复时停止服务，将 clothing.db 放回 data/ 目录',
  }

  await new Promise<void>((resolve, reject) => {
    const output = fs.createWriteStream(target)
    const archive = new ZipArchive({ zlib: { level: 9 } })
    output.on('close', () => resolve())
    output.on('error', reject)
    archive.on('error', reject)
    archive.pipe(output)
    archive.append(JSON.stringify(manifest, null, 2), { name: 'manifest.json' })
    archive.file(DB_FILE, { name: 'clothing.db' })
    void archive.finalize()
  })

  return { path: target, name, size: fs.statSync(target).size, created_at: created }
}

export async function runBackup(reason: string, prefix = 'auto-backup'): Promise<BackupResult> {
  const settings = getSettingsMap(db)
  const autoDir = path.join(BACKUP_DIR, 'auto')
  const result = await createBackupZip({ dir: autoDir, prefix })
  const retention = Math.max(1, Number(settings.auto_backup_retention || 7))
  const files = fs.readdirSync(autoDir)
    .filter((f) => f.endsWith('.zip'))
    .map((f) => ({ f, time: fs.statSync(path.join(autoDir, f)).mtimeMs }))
    .sort((a, b) => b.time - a.time)
  for (const old of files.slice(retention)) {
    try { fs.unlinkSync(path.join(autoDir, old.f)) } catch { /* ignore */ }
  }
  writeSetting(db, 'last_auto_backup_at', result.created_at)
  console.log(`[backup] ${reason}：${result.name}（${Math.round(result.size / 1024)} KB）`)
  return result
}

async function backupIfDue(): Promise<void> {
  try {
    const settings = getSettingsMap(db)
    if (settings.auto_backup_enabled === '0') return
    const last = settings.last_auto_backup_at ? Date.parse(settings.last_auto_backup_at) : 0
    if (last && Date.now() - last < 24 * 60 * 60 * 1000) return
    await runBackup('每日自动备份')
  } catch (err) {
    console.error('[backup] 自动备份失败', err)
  }
}

export function startAutoBackupLoop(): void {
  // 启动后稍等；之后每 6 小时检查一次是否满 24 小时
  setTimeout(() => { void backupIfDue() }, 30_000).unref()
  setInterval(() => { void backupIfDue() }, 6 * 60 * 60 * 1000).unref()
}
