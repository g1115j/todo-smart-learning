import { contextBridge, ipcRenderer } from 'electron'
import type { AppInfo } from '../shared/types'

const api = {
  info: (): Promise<AppInfo> => ipcRenderer.invoke('app:info') as Promise<AppInfo>
}

contextBridge.exposeInMainWorld('api', api)
