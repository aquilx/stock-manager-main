import fs from 'node:fs'
import { createReadStream } from 'node:fs'
import { z } from 'zod'
import { db } from '../appdb'
import { getSettingsMap, writeSetting } from '../db'
import { readJson, sendJson, validate, type Ctx, type Router } from '../http'
import { BACKUP_DIR, createBackupZip, runBackup } from '../backup'
import type { AppSettings } from '../../shared/types'

const settingsSchema = z.object({
  auto_backup_enabled: z.boolean().optional(),
  auto_backup_retention: z.number().int().min(1).max(60).optional(),
})

function currentSettings(): AppSettings {
  const m = getSettingsMap(db)
  return {
    auto_backup_enabled: m.auto_backup_enabled !== '0',
    auto_backup_retention: Number(m.auto_backup_retention || 7),
    last_auto_backup_at: m.last_auto_backup_at || '',
    backup_dir: BACKUP_DIR,
  }
}

async function updateSettings(ctx: Ctx): Promise<void> {
  const b = validate(settingsSchema, await readJson(ctx.req))
  if (b.auto_backup_enabled !== undefined) writeSetting(db, 'auto_backup_enabled', b.auto_backup_enabled ? '1' : '0')
  if (b.auto_backup_retention !== undefined) writeSetting(db, 'auto_backup_retention', String(b.auto_backup_retention))
  sendJson(ctx.res, currentSettings())
}

async function downloadBackup(ctx: Ctx): Promise<void> {
  const result = await createBackupZip()
  ctx.res.writeHead(200, {
    'Content-Type': 'application/zip',
    'Content-Length': result.size,
    'Content-Disposition': `attachment; filename="${result.name}"`,
    'Cache-Control': 'no-store',
  })
  const stream = createReadStream(result.path)
  stream.pipe(ctx.res)
  stream.on('close', () => {
    try { fs.unlinkSync(result.path) } catch { /* ignore */ }
  })
}

export function registerSettingsRoutes(router: Router): void {
  router.get('/api/settings', (ctx) => sendJson(ctx.res, currentSettings()))
  router.put('/api/settings', updateSettings)
  router.get('/api/backup', downloadBackup)
  router.post('/api/backup/run', async (ctx) => sendJson(ctx.res, await runBackup('手动备份', 'manual-backup')))
}
