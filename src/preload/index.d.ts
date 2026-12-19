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

declare global {
  interface Window {
    api: {
      info: () => Promise<AppInfo>
      loadData: () => Promise<LoadResult>
      saveData: (data: AppData) => Promise<void>
      exportBackup: (data: AppData) => Promise<FileResult>
      importBackup: () => Promise<ImportResult>
      exportCsv: (csv: string, name: string) => Promise<FileResult>
      setAiKey: (key: string) => Promise<void>
      clearAiKey: () => Promise<void>
      aiCall: (req: AIRequest) => Promise<AIResult>
      notify: (title: string, body: string) => Promise<void>
      setAutoStart: (enabled: boolean) => Promise<void>
      lockShow: (text: string) => Promise<void>
      lockUpdate: (text: string) => Promise<void>
      lockHide: () => Promise<void>
      onForeground: (cb: (info: ForegroundInfo) => void) => () => void
      onLockEmergency: (cb: () => void) => () => void
    }
  }
}

export {}
