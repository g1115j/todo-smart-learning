/** 主进程、预加载与渲染进程共用的数据类型 */

export interface AppInfo {
  platform: string
  arch: string
  electron: string
  node: string
  chrome: string
  appVersion: string
}

export type PlanStatus = 'todo' | 'doing' | 'done'
export type Priority = 'high' | 'medium' | 'low'
export type CategoryType = 'productive' | 'distracting' | 'neutral'
export type RangeKey = 'day' | 'week' | 'month'

export interface SubTask {
  id: string
  title: string
  done: boolean
}

export interface PlanCard {
  id: string
  title: string
  subject: string
  targetMinutes: number
  dueDate: string
  priority: Priority
  notes: string
  status: PlanStatus
  subtasks: SubTask[]
  createdAt: number
  updatedAt: number
}

export interface FocusSession {
  id: string
  cardId?: string
  subject?: string
  startedAt: number
  endedAt: number
  plannedSeconds: number
  focusSeconds: number
  completed: boolean
  endedReason?: string
  interruptions: number
  deepFocus: boolean
}

export interface InterruptionEvent {
  id: string
  sessionId: string
  at: number
  appName: string
  reason: string
}

export interface CategoryRule {
  id: string
  pattern: string
  target: 'app' | 'title'
  category: CategoryType
  note: string
}

export interface AISettings {
  baseUrl: string
  model: string
  temperature: number
  timeoutMs: number
  apiKeyConfigured: boolean
}

export interface AppSettings {
  focusMinutes: number
  breakMinutes: number
  cycles: number
  deepFocus: boolean
  cooldownMinutes: number
  cooldownUntil: number
  remindersEnabled: boolean
  startReminderTime: string
  breakReminderMinutes: number
  whitelist: string[]
  autoStart: boolean
  dataRetentionDays: number
  ai: AISettings
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  at: number
}

export interface AppData {
  version: number
  plans: PlanCard[]
  sessions: FocusSession[]
  interruptions: InterruptionEvent[]
  rules: CategoryRule[]
  chat: ChatMessage[]
  settings: AppSettings
}

export interface ForegroundInfo {
  appName: string
  title: string
}

export interface AIMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface AIRequest {
  baseUrl: string
  model: string
  temperature: number
  timeoutMs: number
  messages: AIMessage[]
  apiKey?: string
  maxTokens?: number
}

export interface AIResult {
  ok: boolean
  text?: string
  error?: string
}

export interface FileResult {
  ok: boolean
  canceled?: boolean
  path?: string
  error?: string
}

export interface ImportResult extends FileResult {
  data?: AppData
}

export interface PlanDraft {
  title: string
  subject: string
  targetMinutes: number
  dueDate: string
  priority: Priority
  notes: string
  subtasks: string[]
}

export interface LoadResult {
  data: AppData | null
  hasAiKey: boolean
}

export interface ActiveTimer {
  sessionId: string
  cardId?: string
  phase: 'focus' | 'break'
  cycle: number
  cycles: number
  plannedPhaseSeconds: number
  remaining: number
  running: boolean
  deepFocus: boolean
  focusAccumSeconds: number
  totalPlannedFocusSeconds: number
  startedAt: number
  interruptions: number
  whitelist: string[]
}
