import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  Notification,
  screen,
  shell,
  Tray
} from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { callAi, callAiStream } from './ai'
import {
  clearAiKey,
  dataDirectory,
  exportBackup,
  exportBinaryFile,
  exportTextFile,
  hasAiKey,
  importBackup,
  loadData,
  saveData,
  setAiKey
} from './store'
import { formatClock } from '../shared/domain'
import { buildReportHtml, reportFileName } from '../shared/report'
import type {
  AIRequest,
  AIStreamDelta,
  AIStreamRequest,
  AppData,
  FileResult,
  ForegroundInfo,
  RangeKey,
  ShortcutResult,
  ThemeMode
} from '../shared/types'

interface TrayState {
  active: boolean
  phase: 'focus' | 'break'
  running: boolean
  remaining: number
  deepFocus: boolean
}

let mainWindow: BrowserWindow | null = null
let lockWin: BrowserWindow | null = null
let tray: Tray | null = null
let watcher: ChildProcess | null = null
let isQuitting = false
let escCount = 0
let escAt = 0
let minimizeToTray = true
let trayHintShown = false
let currentShortcut = ''
let trayState: TrayState = {
  active: false,
  phase: 'focus',
  running: false,
  remaining: 0,
  deepFocus: false
}

function trayIconPath(): string {
  return app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(__dirname, '../../resources/icon.png')
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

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
    icon: trayIconPath(),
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

  win.on('minimize', () => {
    if (minimizeToTray && tray) {
      win.hide()
    }
  })

  win.on('close', (event) => {
    if (!isQuitting && minimizeToTray && tray) {
      event.preventDefault()
      win.hide()
      if (!trayHintShown && Notification.isSupported()) {
        trayHintShown = true
        const hint = new Notification({
          title: 'TODO 智能学习分析系统',
          body: '应用已最小化到系统托盘，点击托盘图标可重新打开，右键托盘菜单可退出。'
        })
        hint.on('click', showMainWindow)
        hint.show()
      }
    }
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

function refreshTray(): void {
  if (!tray) return
  const status = trayState.active
    ? `${trayState.phase === 'focus' ? (trayState.running ? '专注中' : '已暂停') : '休息中'} ${formatClock(
        trayState.remaining
      )}${trayState.deepFocus ? ' · 深度专注' : ''}`
    : '当前没有进行中的会话'
  tray.setToolTip(`TODO 智能学习分析系统\n${status}`)
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: status, enabled: false },
      { type: 'separator' },
      {
        label: trayState.active ? (trayState.running ? '暂停专注' : '继续专注') : '开始专注',
        click: () => {
          showMainWindow()
          mainWindow?.webContents.send('tray:toggle')
        }
      },
      { label: '打开主界面', click: showMainWindow },
      { type: 'separator' },
      {
        label: '退出',
        click: () => {
          isQuitting = true
          app.quit()
        }
      }
    ])
  )
}

function createTray(): void {
  try {
    let icon = nativeImage.createFromPath(trayIconPath())
    if (icon.isEmpty()) {
      tray = new Tray(nativeImage.createEmpty())
    } else {
      icon = icon.resize({ width: 16, height: 16 })
      tray = new Tray(icon)
    }
    tray.setToolTip('TODO 智能学习分析系统')
    tray.on('click', showMainWindow)
    tray.on('double-click', showMainWindow)
    refreshTray()
  } catch {
    tray = null
  }
}

function registerShortcut(accel: string): ShortcutResult {
  const next = accel.trim()
  if (next === currentShortcut) return { ok: true }
  if (!next) {
    if (currentShortcut) globalShortcut.unregister(currentShortcut)
    currentShortcut = ''
    return { ok: true }
  }
  try {
    const ok = globalShortcut.register(next, () => {
      showMainWindow()
      mainWindow?.webContents.send('shortcut:toggle')
    })
    if (!ok) return { ok: false, error: '快捷键注册失败：可能被其他程序占用或格式不正确' }
    if (currentShortcut) globalShortcut.unregister(currentShortcut)
    currentShortcut = next
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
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
<p>当前不在白名单内的应用已被遮挡，本次分心行为已记录。<br>切换到白名单应用或返回主界面后，遮罩会自动解除。<br>如确需继续使用该应用，可在主界面“专注锁机”页申请临时豁免。</p>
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
  if (lockWin && !lockWin.isDestroyed() && lockWin.isVisible()) {
    lockWin.hide()
    mainWindow?.focus()
  }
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
      'using System.Diagnostics;',
      'using System.Runtime.InteropServices;',
      'using System.Text;',
      'public class TodoFgWatch {',
      '  public delegate void WinEventDelegate(IntPtr hHook, uint ev, IntPtr hwnd, int idObject, int idChild, uint idThread, uint idTime);',
      '  [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint eventMin, uint eventMax, IntPtr hmod, WinEventDelegate cb, uint idProcess, uint idThread, uint flags);',
      '  [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr hHook);',
      '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
      '  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);',
      '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);',
      '  [DllImport("user32.dll")] static extern int GetMessage(out MSG lpMsg, IntPtr hWnd, uint min, uint max);',
      '  [StructLayout(LayoutKind.Sequential)] public struct MSG { public IntPtr hwnd; public uint message; public IntPtr wParam; public IntPtr lParam; public uint time; public int x; public int y; }',
      '  static WinEventDelegate cb;',
      '  static string Esc(string s) {',
      '    StringBuilder b = new StringBuilder();',
      '    foreach (char c in s) {',
      '      if (c == (char)92) b.Append((char)47);',
      '      else if (c == (char)34) b.Append((char)39);',
      '      else if (c < (char)32) b.Append((char)32);',
      '      else b.Append(c);',
      '    }',
      '    return b.ToString();',
      '  }',
      '  static void Emit() {',
      '    try {',
      '      IntPtr h = GetForegroundWindow();',
      '      if (h == IntPtr.Zero) return;',
      '      StringBuilder sb = new StringBuilder(512);',
      '      GetWindowText(h, sb, 512);',
      '      uint pid = 0;',
      '      GetWindowThreadProcessId(h, out pid);',
      '      string name = "";',
      '      try { name = Process.GetProcessById((int)pid).ProcessName; } catch {}',
      '      Console.WriteLine("{\\"appName\\":\\"" + Esc(name) + "\\",\\"title\\":\\"" + Esc(sb.ToString()) + "\\"}");',
      '    } catch {}',
      '  }',
      '  static void OnEvent(IntPtr hHook, uint ev, IntPtr hwnd, int idObject, int idChild, uint idThread, uint idTime) { Emit(); }',
      '  public static void Run() {',
      '    cb = new WinEventDelegate(OnEvent);',
      '    IntPtr hook = SetWinEventHook(0x0003, 0x0003, IntPtr.Zero, cb, 0, 0, 0);',
      '    if (hook == IntPtr.Zero) throw new Exception("hook failed");',
      '    Emit();',
      '    MSG msg;',
      '    while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0) { }',
      '    UnhookWinEvent(hook);',
      '  }',
      '}',
      '"@',
      'try { [TodoFgWatch]::Run() } catch {',
      '  while ($true) {',
      '    try {',
      '      $h = [TodoFgWatch]::GetForegroundWindow()',
      '      $sb = New-Object System.Text.StringBuilder 512',
      '      [void][TodoFgWatch]::GetWindowText($h, $sb, 512)',
      '      $targetPid = [uint32]0',
      '      [void][TodoFgWatch]::GetWindowThreadProcessId($h, [ref]$targetPid)',
      '      $p = Get-Process -Id $targetPid -ErrorAction SilentlyContinue',
      '      $name = if ($p) { $p.ProcessName } else { "" }',
      '      $line = (@{ appName = $name; title = $sb.ToString() } | ConvertTo-Json -Compress)',
      '      [Console]::Out.WriteLine($line)',
      '    } catch {}',
      '    Start-Sleep -Milliseconds 200',
      '  }',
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

async function exportReport(kind: 'pdf' | 'image', data: AppData, range: RangeKey): Promise<FileResult> {
  const html = buildReportHtml(data, range)
  const baseName = reportFileName(range)
  const win = new BrowserWindow({
    width: 900,
    height: 1300,
    x: -32000,
    y: 0,
    show: false,
    skipTaskbar: true,
    frame: false,
    focusable: false,
    backgroundColor: '#ffffff',
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  })
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
    await new Promise((resolve) => setTimeout(resolve, 400))
    if (kind === 'pdf') {
      const pdf = await win.webContents.printToPDF({
        printBackground: true,
        preferCSSPageSize: true,
        pageSize: 'A4'
      })
      return await exportBinaryFile(pdf, `${baseName}.pdf`, 'PDF 文档', 'pdf')
    }
    const height = (await win.webContents.executeJavaScript('document.body.scrollHeight')) as number
    win.setContentSize(900, Math.max(600, Math.min(6000, Math.ceil(height || 1300))))
    win.showInactive()
    await new Promise((resolve) => setTimeout(resolve, 350))
    const image = await win.webContents.capturePage()
    return await exportBinaryFile(image.toPNG(), `${baseName}.png`, 'PNG 图片', 'png')
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  } finally {
    if (!win.isDestroyed()) win.destroy()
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
  ipcMain.handle('data:dataDir', () => dataDirectory())
  ipcMain.handle('report:export', async (_event, kind: 'pdf' | 'image', data: AppData, range: RangeKey) =>
    exportReport(kind, data, range)
  )

  ipcMain.handle('ai:setKey', async (_event, key: string) => {
    await setAiKey(key)
  })
  ipcMain.handle('ai:clearKey', async () => {
    await clearAiKey()
  })
  ipcMain.handle('ai:call', async (_event, req: AIRequest) => callAi(req))
  ipcMain.handle('ai:stream', async (event, payload: AIStreamRequest) =>
    callAiStream(payload.req, (delta) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('ai:delta', { id: payload.id, delta } satisfies AIStreamDelta)
      }
    })
  )

  ipcMain.handle('app:notify', (_event, title: string, body: string, cardId?: string) => {
    if (Notification.isSupported()) {
      const notification = new Notification({ title, body })
      notification.on('click', () => {
        showMainWindow()
        if (cardId) mainWindow?.webContents.send('notification:click', cardId)
      })
      notification.show()
    }
  })
  ipcMain.handle('app:setAutoStart', (_event, enabled: boolean) => {
    app.setLoginItemSettings({ openAtLogin: enabled })
  })
  ipcMain.handle('app:setTheme', (_event, theme: ThemeMode) => {
    nativeTheme.themeSource = theme === 'dark' ? 'dark' : theme === 'system' ? 'system' : 'light'
  })
  ipcMain.handle('app:setShortcut', (_event, accel: string) => registerShortcut(accel))
  ipcMain.handle('app:setTrayPrefs', (_event, prefs: { minimizeToTray: boolean }) => {
    minimizeToTray = Boolean(prefs.minimizeToTray)
  })
  ipcMain.on('tray:update', (_event, state: TrayState) => {
    trayState = { ...trayState, ...state }
    refreshTray()
  })

  ipcMain.handle('lock:show', (_event, text: string) => showLock(text))
  ipcMain.handle('lock:update', (_event, text: string) => updateLockText(text))
  ipcMain.handle('lock:hide', () => hideLock())
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => showMainWindow())

  app.whenReady().then(() => {
    registerIpc()
    createWindow()
    createTray()
    startForegroundWatcher()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
      else showMainWindow()
    })
  })
}

app.on('before-quit', () => {
  isQuitting = true
  globalShortcut.unregisterAll()
  if (watcher) {
    watcher.kill()
    watcher = null
  }
  if (lockWin && !lockWin.isDestroyed()) lockWin.destroy()
  if (tray) {
    tray.destroy()
    tray = null
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
