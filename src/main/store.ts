import { app, dialog, safeStorage } from 'electron'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import type { AppData, FileResult, ImportResult } from '../shared/types'

const DATA_DIR = join(app.getPath('userData'), 'todo-learning')
const DATA_FILE = join(DATA_DIR, 'data.json')
const KEY_FILE = join(DATA_DIR, 'ai-key.bin')
const BACKUP_DIR = join(DATA_DIR, 'backups')

async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true })
}

export async function loadData(): Promise<AppData | null> {
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8')
    const parsed = JSON.parse(raw) as AppData
    if (!parsed || typeof parsed !== 'object') return null
    return parsed
  } catch {
    return null
  }
}

async function rotateBackup(): Promise<void> {
  try {
    await ensureDir(BACKUP_DIR)
    const today = new Date().toISOString().slice(0, 10)
    const dest = join(BACKUP_DIR, `todo-${today}.json`)
    try {
      await fs.access(dest)
    } catch {
      try {
        const existing = await fs.readFile(DATA_FILE, 'utf8')
        await fs.writeFile(dest, existing, 'utf8')
      } catch {
        // 首次运行尚无旧数据
      }
    }
    const files = (await fs.readdir(BACKUP_DIR))
      .filter((f) => /^todo-\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .sort()
    for (const f of files.slice(0, Math.max(0, files.length - 7))) {
      await fs.unlink(join(BACKUP_DIR, f)).catch(() => undefined)
    }
  } catch {
    // 备份失败不阻塞保存
  }
}

export async function saveData(data: AppData): Promise<void> {
  await ensureDir(DATA_DIR)
  await rotateBackup()
  const tmp = `${DATA_FILE}.tmp`
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8')
  await fs.rename(tmp, DATA_FILE)
}

export async function setAiKey(key: string): Promise<void> {
  await ensureDir(DATA_DIR)
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('当前系统不支持安全加密存储')
  }
  const encrypted = safeStorage.encryptString(key)
  await fs.writeFile(KEY_FILE, encrypted)
}

export async function clearAiKey(): Promise<void> {
  await fs.unlink(KEY_FILE).catch(() => undefined)
}

export async function hasAiKey(): Promise<boolean> {
  try {
    await fs.access(KEY_FILE)
    return true
  } catch {
    return false
  }
}

export async function getAiKey(): Promise<string> {
  try {
    const buf = await fs.readFile(KEY_FILE)
    if (!safeStorage.isEncryptionAvailable()) return ''
    return safeStorage.decryptString(buf)
  } catch {
    return ''
  }
}

export async function exportBackup(data: AppData): Promise<FileResult> {
  const res = await dialog.showSaveDialog({
    title: '导出备份',
    defaultPath: `todo-backup-${new Date().toISOString().slice(0, 10)}.json`,
    filters: [{ name: 'JSON 备份文件', extensions: ['json'] }]
  })
  if (res.canceled || !res.filePath) return { ok: false, canceled: true }
  try {
    await fs.writeFile(res.filePath, JSON.stringify(data, null, 2), 'utf8')
    return { ok: true, path: res.filePath }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

export async function importBackup(): Promise<ImportResult> {
  const res = await dialog.showOpenDialog({
    title: '导入备份',
    properties: ['openFile'],
    filters: [{ name: 'JSON 备份文件', extensions: ['json'] }]
  })
  if (res.canceled || res.filePaths.length === 0) return { ok: false, canceled: true }
  try {
    const raw = await fs.readFile(res.filePaths[0], 'utf8')
    const parsed = JSON.parse(raw) as AppData
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.plans) ||
      !Array.isArray(parsed.sessions) ||
      !parsed.settings
    ) {
      return { ok: false, error: '备份文件格式不正确' }
    }
    return { ok: true, path: res.filePaths[0], data: parsed }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

export async function exportTextFile(
  content: string,
  defaultName: string,
  filterName: string,
  ext: string,
  bom = false
): Promise<FileResult> {
  const res = await dialog.showSaveDialog({
    title: '导出文件',
    defaultPath: defaultName,
    filters: [{ name: filterName, extensions: [ext] }]
  })
  if (res.canceled || !res.filePath) return { ok: false, canceled: true }
  try {
    await fs.writeFile(res.filePath, bom ? `\uFEFF${content}` : content, 'utf8')
    return { ok: true, path: res.filePath }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

export async function exportBinaryFile(
  content: Buffer,
  defaultName: string,
  filterName: string,
  ext: string
): Promise<FileResult> {
  const res = await dialog.showSaveDialog({
    title: '导出报表',
    defaultPath: defaultName,
    filters: [{ name: filterName, extensions: [ext] }]
  })
  if (res.canceled || !res.filePath) return { ok: false, canceled: true }
  try {
    await fs.writeFile(res.filePath, content)
    return { ok: true, path: res.filePath }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

export function dataDirectory(): string {
  return DATA_DIR
}
