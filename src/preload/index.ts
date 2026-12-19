import { contextBridge, ipcRenderer } from 'electron'
import type {
  AIRequest,
  AIResult,
  AppData,
  AppInfo,
  FileResult,
  ForegroundInfo,
  ImportResult,
  LoadResult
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
  setAiKey: (key: string): Promise<void> => ipcRenderer.invoke('ai:setKey', key) as Promise<void>,
  clearAiKey: (): Promise<void> => ipcRenderer.invoke('ai:clearKey') as Promise<void>,
  aiCall: (req: AIRequest): Promise<AIResult> => ipcRenderer.invoke('ai:call', req) as Promise<AIResult>,
  notify: (title: string, body: string): Promise<void> =>
    ipcRenderer.invoke('app:notify', title, body) as Promise<void>,
  setAutoStart: (enabled: boolean): Promise<void> =>
    ipcRenderer.invoke('app:setAutoStart', enabled) as Promise<void>,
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
  }
}

contextBridge.exposeInMainWorld('api', api)
