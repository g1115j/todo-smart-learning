import type {
  AIRequest,
  AIResult,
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

declare global {
  interface Window {
    api: {
      info: () => Promise<AppInfo>
      loadData: () => Promise<LoadResult>
      saveData: (data: AppData) => Promise<void>
      exportBackup: (data: AppData) => Promise<FileResult>
      importBackup: () => Promise<ImportResult>
      exportCsv: (csv: string, name: string) => Promise<FileResult>
      exportReport: (kind: 'pdf' | 'image', data: AppData, range: RangeKey) => Promise<FileResult>
      getDataDir: () => Promise<string>
      setAiKey: (key: string) => Promise<void>
      clearAiKey: () => Promise<void>
      aiCall: (req: AIRequest) => Promise<AIResult>
      aiStream: (req: AIRequest, onDelta: (delta: string) => void) => Promise<AIResult>
      notify: (title: string, body: string, cardId?: string) => Promise<void>
      setAutoStart: (enabled: boolean) => Promise<void>
      setTheme: (theme: ThemeMode) => Promise<void>
      setShortcut: (accel: string) => Promise<ShortcutResult>
      setTrayPrefs: (prefs: { minimizeToTray: boolean }) => Promise<void>
      updateTray: (state: {
        active: boolean
        phase: 'focus' | 'break'
        running: boolean
        remaining: number
        deepFocus: boolean
      }) => void
      lockShow: (text: string) => Promise<void>
      lockUpdate: (text: string) => Promise<void>
      lockHide: () => Promise<void>
      onForeground: (cb: (info: ForegroundInfo) => void) => () => void
      onLockEmergency: (cb: () => void) => () => void
      onTrayToggle: (cb: () => void) => () => void
      onShortcutToggle: (cb: () => void) => () => void
      onNotificationClick: (cb: (cardId: string) => void) => () => void
    }
  }
}

export {}
