import { app, BrowserWindow, ipcMain, Notification, screen, shell } from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { callAi } from './ai'
import {
  clearAiKey,
  exportBackup,
  exportTextFile,
  hasAiKey,
  importBackup,
  loadData,
  saveData,
  setAiKey
} from './store'
import type { AIRequest, AppData, ForegroundInfo } from '../shared/types'

let mainWindow: BrowserWindow | null = null
let lockWin: BrowserWindow | null = null
let watcher: ChildProcess | null = null
let isQuitting = false
let escCount = 0
let escAt = 0

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 1080,
    minHeight: 700,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0b0e14',
    title: 'TODO 智能学习分析系统',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })
  mainWindow = win

  win.once('ready-to-show', () => win.show())

  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  const rendererUrl = process.env['ELECTRON_RENDERER_URL']
  if (rendererUrl) {
    void win.loadURL(rendererUrl)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
  })
}

function lockHtml(): string {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><title>深度专注锁机中</title>
<style>
  html,body{height:100%;margin:0}
  body{background:radial-gradient(1000px 600px at 20% 0%,#16233a 0%,transparent 60%),radial-gradient(800px 500px at 85% 10%,#102a24 0%,transparent 55%),#0b0e14;color:#e6edf7;font-family:'Microsoft YaHei',system-ui,sans-serif;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:18px;user-select:none}
  .tag{font-size:13px;color:#2ee6a8;border:1px solid rgba(46,230,168,.35);background:rgba(46,230,168,.08);padding:5px 14px;border-radius:999px;letter-spacing:.12em}
  h1{margin:0;font-size:44px;letter-spacing:.04em}
  .time{font-size:72px;font-weight:700;font-variant-numeric:tabular-nums;color:#fff}
  p{margin:0;color:#8b9bb4;font-size:15px;line-height:1.8;text-align:center}
  .hint{margin-top:20px;color:#5f6f88;font-size:12px}
</style></head><body>
<div class="tag">深度专注模式 · 锁机中</div>
<h1>检测到分心行为，请返回学习</h1>
<div class="time" id="countdown">--:--</div>
<p>当前不在白名单内的应用已被遮挡，本次分心行为已记录。<br>切换到白名单应用或返回主界面后，遮罩会自动解除。</p>
<div class="hint">紧急退出：连续按 3 次 Esc（仅用于异常情况）</div>
</body></html>`
}

function updateLockText(text: string): void {
  if (!lockWin || lockWin.isDestroyed()) return
  const safe = JSON.stringify(text)
  void lockWin.webContents
    .executeJavaScript(
      `(() => { const el = document.getElementById('countdown'); if (el) el.textContent = ${safe}; })()`
    )
    .catch(() => undefined)
}

function ensureLockWindow(): BrowserWindow {
  if (lockWin && !lockWin.isDestroyed()) return lockWin
  const win = new BrowserWindow({
    frame: false,
    movable: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
    backgroundColor: '#0b0e14',
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true }
  })
  void win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(lockHtml()))
  win.setAlwaysOnTop(true, 'screen-saver')
  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      win.hide()
    }
  })
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      event.preventDefault()
      const now = Date.now()
      if (now - escAt > 3000) escCount = 0
      escAt = now
      escCount += 1
      if (escCount >= 3) {
        escCount = 0
        hideLock()
        mainWindow?.webContents.send('lock:emergency')
      }
    }
  })
  lockWin = win
  return win
}

function showLock(text: string): void {
  const win = ensureLockWindow()
  const displays = screen.getAllDisplays()
  if (displays.length > 0) {
    const minX = Math.min(...displays.map((d) => d.bounds.x))
    const minY = Math.min(...displays.map((d) => d.bounds.y))
    const maxX = Math.max(...displays.map((d) => d.bounds.x + d.bounds.width))
    const maxY = Math.max(...displays.map((d) => d.bounds.y + d.bounds.height))
    win.setBounds({ x: minX, y: minY, width: maxX - minX, height: maxY - minY })
  }
  win.setAlwaysOnTop(true, 'screen-saver')
  win.show()
  win.setAlwaysOnTop(true, 'screen-saver')
  win.focus()
  updateLockText(text)
}

function hideLock(): void {
  if (lockWin && !lockWin.isDestroyed() && lockWin.isVisible()) lockWin.hide()
}

function ownProcessName(): string {
  return basename(process.execPath).replace(/\.exe$/i, '').toLowerCase()
}

function startForegroundWatcher(): void {
  if (process.platform !== 'win32') return
  try {
    const script = [
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
      'Add-Type -TypeDefinition @"',
      'using System;',
      'using System.Runtime.InteropServices;',
      'using System.Text;',
      'public class TodoFg {',
      '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
      '  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);',
      '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);',
      '}',
      '"@',
      'while ($true) {',
      '  try {',
      '    $h = [TodoFg]::GetForegroundWindow()',
      '    $sb = New-Object System.Text.StringBuilder 512',
      '    [void][TodoFg]::GetWindowText($h, $sb, 512)',
      '    $targetPid = [uint32]0',
      '    [void][TodoFg]::GetWindowThreadProcessId($h, [ref]$targetPid)',
      '    $p = Get-Process -Id $targetPid -ErrorAction SilentlyContinue',
      '    $name = if ($p) { $p.ProcessName } else { "" }',
      '    $title = $sb.ToString()',
      '    $line = (@{ appName = $name; title = $title } | ConvertTo-Json -Compress)',
      '    [Console]::Out.WriteLine($line)',
      '  } catch {}',
      '  Start-Sleep -Milliseconds 500',
      '}'
    ].join('\n')
    const scriptDir = join(app.getPath('userData'), 'todo-learning')
    mkdirSync(scriptDir, { recursive: true })
    const scriptPath = join(scriptDir, 'foreground-watcher.ps1')
    writeFileSync(scriptPath, `\uFEFF${script}`, 'utf8')
    watcher = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
    )
    let buffer = ''
    watcher.stdout?.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('utf8')
      let idx = buffer.indexOf('\n')
      while (idx >= 0) {
        const line = buffer.slice(0, idx).trim()
        buffer = buffer.slice(idx + 1)
        if (line) {
          try {
            const info = JSON.parse(line) as ForegroundInfo
            const appName = String(info.appName ?? '')
            const skipOwn = lockWin && !lockWin.isDestroyed() && lockWin.isVisible()
            if (!(skipOwn && appName.toLowerCase() === ownProcessName())) {
              mainWindow?.webContents.send('focus:foreground', {
                appName,
                title: String(info.title ?? '')
              } satisfies ForegroundInfo)
            }
          } catch {
            // 忽略无法解析的输出
          }
        }
        idx = buffer.indexOf('\n')
      }
    })
    watcher.on('exit', () => {
      watcher = null
    })
  } catch {
    // 监听失败时锁机降级为手动模式
  }
}

function registerIpc(): void {
  ipcMain.handle('app:info', () => ({
    platform: process.platform,
    arch: process.arch,
    electron: process.versions.electron,
    node: process.versions.node,
    chrome: process.versions.chrome,
    appVersion: app.getVersion()
  }))

  ipcMain.handle('data:load', async () => ({
    data: await loadData(),
    hasAiKey: await hasAiKey()
  }))
  ipcMain.handle('data:save', async (_event, data: AppData) => {
    await saveData(data)
  })
  ipcMain.handle('data:exportBackup', async (_event, data: AppData) => exportBackup(data))
  ipcMain.handle('data:importBackup', async () => importBackup())
  ipcMain.handle('data:exportCsv', async (_event, csv: string, name: string) =>
    exportTextFile(csv, name, 'CSV 表格', 'csv', true)
  )

  ipcMain.handle('ai:setKey', async (_event, key: string) => {
    await setAiKey(key)
  })
  ipcMain.handle('ai:clearKey', async () => {
    await clearAiKey()
  })
  ipcMain.handle('ai:call', async (_event, req: AIRequest) => callAi(req))

  ipcMain.handle('app:notify', (_event, title: string, body: string) => {
    if (Notification.isSupported()) {
      new Notification({ title, body }).show()
    }
  })
  ipcMain.handle('app:setAutoStart', (_event, enabled: boolean) => {
    app.setLoginItemSettings({ openAtLogin: enabled })
  })

  ipcMain.handle('lock:show', (_event, text: string) => showLock(text))
  ipcMain.handle('lock:update', (_event, text: string) => updateLockText(text))
  ipcMain.handle('lock:hide', () => hideLock())
}

app.whenReady().then(() => {
  registerIpc()
  createWindow()
  startForegroundWatcher()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  isQuitting = true
  if (watcher) {
    watcher.kill()
    watcher = null
  }
  if (lockWin && !lockWin.isDestroyed()) lockWin.destroy()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
