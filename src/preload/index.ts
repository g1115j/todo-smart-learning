import { contextBridge, ipcRenderer } from 'electron'
import type {
  AIRequest,
  AIResult,
  AIStreamDelta,
  AppData,
  AppInfo,
  FileResult,
  ForegroundInfo,
  ImportResult,
  LoadResult,
  RangeKey,
  ShortcutResult,
  ThemeMode
} from '../shared/types'

const api = {
  info: (): Promise<AppInfo> => ipcRenderer.invoke('app:info') as Promise<AppInfo>,
  loadData: (): Promise<LoadResult> => ipcRenderer.invoke('data:load') as Promise<LoadResult>,
  saveData: (data: AppData): Promise<void> => ipcRenderer.invoke('data:save', data) as Promise<void>,
  exportBackup: (data: AppData): Promise<FileResult> =>
    ipcRenderer.invoke('data:exportBackup', data) as Promise<FileResult>,
  importBackup: (): Promise<ImportResult> => ipcRenderer.invoke('data:importBackup') as Promise<ImportResult>,
  exportCsv: (csv: string, name: string): Promise<FileResult> =>
    ipcRenderer.invoke('data:exportCsv', csv, name) as Promise<FileResult>,
  exportReport: (kind: 'pdf' | 'image', data: AppData, range: RangeKey): Promise<FileResult> =>
    ipcRenderer.invoke('report:export', kind, data, range) as Promise<FileResult>,
  getDataDir: (): Promise<string> => ipcRenderer.invoke('data:dataDir') as Promise<string>,
  setAiKey: (key: string): Promise<void> => ipcRenderer.invoke('ai:setKey', key) as Promise<void>,
  clearAiKey: (): Promise<void> => ipcRenderer.invoke('ai:clearKey') as Promise<void>,
  aiCall: (req: AIRequest): Promise<AIResult> => ipcRenderer.invoke('ai:call', req) as Promise<AIResult>,
  aiStream: (req: AIRequest, onDelta: (delta: string) => void): Promise<AIResult> => {
    const id = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
    const listener = (_event: unknown, payload: AIStreamDelta): void => {
      if (payload && payload.id === id && typeof payload.delta === 'string') onDelta(payload.delta)
    }
    ipcRenderer.on('ai:delta', listener)
    return (ipcRenderer.invoke('ai:stream', { id, req }) as Promise<AIResult>).finally(() => {
      ipcRenderer.removeListener('ai:delta', listener)
    })
  },
  notify: (title: string, body: string, cardId?: string): Promise<void> =>
    ipcRenderer.invoke('app:notify', title, body, cardId) as Promise<void>,
  setAutoStart: (enabled: boolean): Promise<void> =>
    ipcRenderer.invoke('app:setAutoStart', enabled) as Promise<void>,
  setTheme: (theme: ThemeMode): Promise<void> => ipcRenderer.invoke('app:setTheme', theme) as Promise<void>,
  setShortcut: (accel: string): Promise<ShortcutResult> =>
    ipcRenderer.invoke('app:setShortcut', accel) as Promise<ShortcutResult>,
  setTrayPrefs: (prefs: { minimizeToTray: boolean }): Promise<void> =>
    ipcRenderer.invoke('app:setTrayPrefs', prefs) as Promise<void>,
  updateTray: (state: {
    active: boolean
    phase: 'focus' | 'break'
    running: boolean
    remaining: number
    deepFocus: boolean
  }): void => {
    ipcRenderer.send('tray:update', state)
  },
  lockShow: (text: string): Promise<void> => ipcRenderer.invoke('lock:show', text) as Promise<void>,
  lockUpdate: (text: string): Promise<void> => ipcRenderer.invoke('lock:update', text) as Promise<void>,
  lockHide: (): Promise<void> => ipcRenderer.invoke('lock:hide') as Promise<void>,
  onForeground: (cb: (info: ForegroundInfo) => void): (() => void) => {
    const listener = (_event: unknown, info: ForegroundInfo): void => cb(info)
    ipcRenderer.on('focus:foreground', listener)
    return () => ipcRenderer.removeListener('focus:foreground', listener)
  },
  onLockEmergency: (cb: () => void): (() => void) => {
    const listener = (): void => cb()
    ipcRenderer.on('lock:emergency', listener)
    return () => ipcRenderer.removeListener('lock:emergency', listener)
  },
  onTrayToggle: (cb: () => void): (() => void) => {
    const listener = (): void => cb()
    ipcRenderer.on('tray:toggle', listener)
    return () => ipcRenderer.removeListener('tray:toggle', listener)
  },
  onShortcutToggle: (cb: () => void): (() => void) => {
    const listener = (): void => cb()
    ipcRenderer.on('shortcut:toggle', listener)
    return () => ipcRenderer.removeListener('shortcut:toggle', listener)
  },
  onNotificationClick: (cb: (cardId: string) => void): (() => void) => {
    const listener = (_event: unknown, cardId: string): void => cb(String(cardId ?? ''))
    ipcRenderer.on('notification:click', listener)
    return () => ipcRenderer.removeListener('notification:click', listener)
  }
}

contextBridge.exposeInMainWorld('api', api)
