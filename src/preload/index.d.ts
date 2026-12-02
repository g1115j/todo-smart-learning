import type { AppInfo } from '../shared/types'

declare global {
  interface Window {
    api: {
      info: () => Promise<AppInfo>
    }
  }
}

export {}
