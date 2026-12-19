import type {
  AppData,
  CategoryRule,
  CategoryType,
  InterruptionEvent,
  PlanCard,
  PlanDraft,
  Priority,
  RangeKey
} from './types'

export const DEFAULT_GLOBAL_SHORTCUT = 'CommandOrControl+Alt+F'

export const uid = (prefix = 'id'): string =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`

export function todayKey(ts: number = Date.now()): string {
  const d = new Date(ts)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

export function createDefaultData(): AppData {
  return {
    version: 1,
    plans: [],
    sessions: [],
    interruptions: [],
    exemptions: [],
    rules: [],
    chat: [],
    settings: {
      focusMinutes: 25,
      breakMinutes: 5,
      cycles: 2,
      deepFocus: true,
      cooldownMinutes: 3,
      cooldownUntil: 0,
      remindersEnabled: true,
      startReminderTime: '09:00',
      breakReminderMinutes: 30,
      dndEnabled: false,
      dndStart: '22:00',
      dndEnd: '08:00',
      whitelist: [],
      autoStart: false,
      dataRetentionDays: 365,
      theme: 'dark',
      minimizeToTray: true,
      exemptionDailyQuota: 2,
      globalShortcut: DEFAULT_GLOBAL_SHORTCUT,
      ai: {
        baseUrl: '',
        model: '',
        temperature: 0.7,
        timeoutMs: 30000,
        apiKeyConfigured: false
      }
    }
  }
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

export function formatMinutes(seconds: number): string {
  const mins = Math.round(seconds / 60)
  if (mins < 60) return `${mins} 分钟`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m === 0 ? `${h} 小时` : `${h} 小时 ${m} 分钟`
}

const DISTRACTING_APPS = [
  'steam',
  'wechat',
  'weixin',
  'wecom',
  'qq',
  'tim',
  'bilibili',
  'douyin',
  'tiktok',
  'weibo',
  'iqiyi',
  'youku',
  'cloudmusic',
  'neteasemusic',
  'kugou',
  'spotify',
  'taobao',
  'pinduoduo',
  'jd',
  'taptap',
  'epicgames',
  'wegame',
  'douyu',
  'huya',
  'kuaishou',
  'xiaohongshu'
]

const PRODUCTIVE_APPS = [
  'code',
  'idea',
  'idea64',
  'webstorm',
  'pycharm',
  'studio64',
  'eclipse',
  'winword',
  'wps',
  'excel',
  'powerpnt',
  'notion',
  'obsidian',
  'anki',
  'typora',
  'cursor',
  'deepl',
  'windowsterminal',
  'wt',
  'cmd',
  'powershell',
  'pwsh',
  'todo-smart-learning',
  'electron'
]

const BROWSERS = ['chrome', 'msedge', 'firefox', 'brave', 'opera', '360se', 'qqbrowser']

const DISTRACTING_TITLE_WORDS = [
  'bilibili',
  '哔哩哔哩',
  'youtube',
  '抖音',
  'douyin',
  '微博',
  'weibo',
  '淘宝',
  'taobao',
  '京东',
  'jd.com',
  '游戏',
  'steam',
  '直播',
  'douyu',
  'huya',
  '小红书',
  '爱奇艺',
  '优酷',
  '腾讯视频'
]

const PRODUCTIVE_TITLE_WORDS = [
  'github',
  'stackoverflow',
  'stack overflow',
  '知网',
  'cnki',
  '学习',
  '课程',
  '教程',
  '文档',
  'docs',
  'mdn',
  'leetcode',
  '慕课',
  'mooc',
  'wikipedia',
  '维基',
  '翻译',
  'translate',
  'arxiv',
  '论文',
  '题库',
  '作业',
  '实验报告'
]

export interface Classification {
  category: CategoryType
  reason: string
}

export function classifyForeground(
  appName: string,
  title: string,
  rules: CategoryRule[],
  whitelist: string[]
): Classification {
  const app = appName.toLowerCase().replace(/\.exe$/i, '').trim()
  const titleLower = title.toLowerCase()
  if (!app) return { category: 'neutral', reason: '未识别应用' }

  if (whitelist.some((w) => w.trim().toLowerCase().replace(/\.exe$/i, '') === app)) {
    return { category: 'productive', reason: '白名单应用' }
  }

  for (const rule of rules) {
    const pattern = rule.pattern.trim().toLowerCase()
    if (!pattern) continue
    const target = rule.target === 'title' ? titleLower : app
    if (target.includes(pattern)) {
      const label = rule.category === 'productive' ? '学习' : rule.category === 'distracting' ? '分心' : '中性'
      return { category: rule.category, reason: `自定义规则：${rule.pattern}（${label}）` }
    }
  }

  if (BROWSERS.includes(app)) {
    if (DISTRACTING_TITLE_WORDS.some((w) => titleLower.includes(w))) {
      return { category: 'distracting', reason: '浏览器内容命中娱乐关键词' }
    }
    if (PRODUCTIVE_TITLE_WORDS.some((w) => titleLower.includes(w))) {
      return { category: 'productive', reason: '浏览器内容命中学习关键词' }
    }
    return { category: 'neutral', reason: '浏览器当前页面未命中规则' }
  }

  if (DISTRACTING_APPS.includes(app)) {
    return { category: 'distracting', reason: '内置规则：分心应用' }
  }
  if (PRODUCTIVE_APPS.includes(app)) {
    return { category: 'productive', reason: '内置规则：学习/工作应用' }
  }

  if (DISTRACTING_TITLE_WORDS.some((w) => titleLower.includes(w))) {
    return { category: 'distracting', reason: '窗口标题命中娱乐关键词' }
  }
  if (PRODUCTIVE_TITLE_WORDS.some((w) => titleLower.includes(w))) {
    return { category: 'productive', reason: '窗口标题命中学习关键词' }
  }
  return { category: 'neutral', reason: '未命中内置规则' }
}

export interface PeriodStats {
  totalSeconds: number
  sessionCount: number
  completedCount: number
  avgSeconds: number
  interruptionCount: number
  reasons: { label: string; count: number }[]
  apps: { label: string; count: number }[]
  subjects: { label: string; seconds: number }[]
  planCompletionRate: number
  focusScore: number
  scoreBreakdown: { label: string; value: string }[]
  series: { label: string; seconds: number }[]
  streak: number
  prevTotalSeconds: number
  prevFocusScore: number
}

function startOfDay(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function weekStartKey(ts: number = Date.now()): string {
  const d = new Date(startOfDay(ts))
  const day = d.getDay() === 0 ? 7 : d.getDay()
  d.setDate(d.getDate() - (day - 1))
  return todayKey(d.getTime())
}

export function weekEndKeyOf(ts: number = Date.now()): string {
  const d = new Date(startOfDay(ts))
  const day = d.getDay() === 0 ? 7 : d.getDay()
  d.setDate(d.getDate() + (7 - day))
  return todayKey(d.getTime())
}

/** 周期重复计划模板：按日/周生成实例，已存在的实例不会重复生成，历史实例保持不变 */
export function ensureRecurringInstances(data: AppData, now: number = Date.now()): AppData {
  const templates = data.plans.filter((p) => p.repeat === 'daily' || p.repeat === 'weekly')
  if (templates.length === 0) return data
  const dayKey = todayKey(now)
  const weekKey = weekStartKey(now)
  const weekEnd = weekEndKeyOf(now)
  const existing = new Set(
    data.plans
      .filter((p) => p.templateId && p.instanceKey)
      .map((p) => `${p.templateId}|${p.instanceKey}`)
  )
  const created: PlanCard[] = []
  for (const tpl of templates) {
    const instanceKey = tpl.repeat === 'daily' ? dayKey : weekKey
    if (existing.has(`${tpl.id}|${instanceKey}`)) continue
    created.push({
      id: uid('plan'),
      title: tpl.title,
      subject: tpl.subject,
      targetMinutes: tpl.targetMinutes,
      dueDate: tpl.repeat === 'daily' ? dayKey : weekEnd,
      priority: tpl.priority,
      notes: tpl.notes,
      status: 'todo',
      subtasks: tpl.subtasks.map((s) => ({ id: uid('sub'), title: s.title, done: false })),
      repeat: 'none',
      templateId: tpl.id,
      instanceKey,
      createdAt: now,
      updatedAt: now
    })
  }
  if (created.length === 0) return data
  return { ...data, plans: [...created, ...data.plans] }
}

/** 判断当前时间是否处于免打扰时段（支持跨午夜，如 22:00–08:00） */
export function isWithinDnd(start: string, end: string, now: number = Date.now()): boolean {
  const toMinutes = (value: string): number | null => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
    if (!m) return null
    const h = Number(m[1])
    const min = Number(m[2])
    if (h < 0 || h > 23 || min < 0 || min > 59) return null
    return h * 60 + min
  }
  const s = toMinutes(start)
  const e = toMinutes(end)
  if (s === null || e === null || s === e) return false
  const d = new Date(now)
  const cur = d.getHours() * 60 + d.getMinutes()
  return s < e ? cur >= s && cur < e : cur >= s || cur < e
}

export function countExemptionsToday(data: AppData, now: number = Date.now()): number {
  const key = todayKey(now)
  return (data.exemptions ?? []).filter((e) => e.date === key).length
}

/** 按数据保留天数清理会话、中断与豁免记录 */
export function pruneOldData(data: AppData, now: number = Date.now()): AppData {
  const days = Math.min(3650, Math.max(30, Math.round(data.settings.dataRetentionDays || 365)))
  const cutoff = now - days * 86400000
  const sessions = data.sessions.filter((s) => s.startedAt >= cutoff)
  const keep = new Set(sessions.map((s) => s.id))
  const interruptions = data.interruptions.filter((i) => i.at >= cutoff && (keep.has(i.sessionId) || !i.sessionId))
  const exemptions = (data.exemptions ?? []).filter((e) => e.at >= cutoff)
  if (
    sessions.length === data.sessions.length &&
    interruptions.length === data.interruptions.length &&
    exemptions.length === (data.exemptions ?? []).length
  ) {
    return data
  }
  return { ...data, sessions, interruptions, exemptions }
}

function startOfWeek(ts: number): number {
  const d = new Date(startOfDay(ts))
  const day = d.getDay() === 0 ? 7 : d.getDay()
  d.setDate(d.getDate() - (day - 1))
  return d.getTime()
}

function rangeBounds(range: RangeKey, now = Date.now()): { start: number; end: number } {
  if (range === 'day') {
    const start = startOfDay(now)
    return { start, end: start + 86400000 }
  }
  if (range === 'week') {
    const start = startOfWeek(now)
    return { start, end: start + 7 * 86400000 }
  }
  const d = new Date(now)
  const start = new Date(d.getFullYear(), d.getMonth(), 1).getTime()
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime()
  return { start, end }
}

function previousBounds(range: RangeKey, now: number): { start: number; end: number } {
  if (range === 'day') {
    const start = startOfDay(now) - 86400000
    return { start, end: start + 86400000 }
  }
  if (range === 'week') {
    const start = startOfWeek(now) - 7 * 86400000
    return { start, end: start + 7 * 86400000 }
  }
  const d = new Date(now)
  const start = new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime()
  const end = new Date(d.getFullYear(), d.getMonth(), 1).getTime()
  return { start, end }
}

export function computeStats(data: AppData, range: RangeKey, now = Date.now()): PeriodStats {
  const cur = rangeBounds(range, now)
  const current = computeCore(data, range, cur.start, cur.end, now)
  const prevB = previousBounds(range, now)
  const prev = computeCore(data, range, prevB.start, prevB.end, now)
  return { ...current, prevTotalSeconds: prev.totalSeconds, prevFocusScore: prev.focusScore }
}

function computeCore(
  data: AppData,
  range: RangeKey,
  start: number,
  end: number,
  now: number
): PeriodStats {
  const sessions = data.sessions.filter((s) => s.startedAt >= start && s.startedAt < end)
  const sessionIds = new Set(sessions.map((s) => s.id))
  const interruptions = data.interruptions.filter(
    (i) => sessionIds.has(i.sessionId) || (i.at >= start && i.at < end)
  )

  const totalSeconds = sessions.reduce((sum, s) => sum + s.focusSeconds, 0)
  const completedCount = sessions.filter((s) => s.completed).length
  const avgSeconds = sessions.length ? Math.round(totalSeconds / sessions.length) : 0

  const reasonMap = new Map<string, number>()
  for (const it of interruptions) reasonMap.set(it.reason, (reasonMap.get(it.reason) ?? 0) + 1)
  const reasons = [...reasonMap.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)

  const appMap = new Map<string, number>()
  for (const it of interruptions) appMap.set(it.appName, (appMap.get(it.appName) ?? 0) + 1)
  const apps = [...appMap.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)

  const subjectMap = new Map<string, number>()
  for (const s of sessions) {
    const key = s.subject?.trim() || '未分类'
    subjectMap.set(key, (subjectMap.get(key) ?? 0) + s.focusSeconds)
  }
  const subjects = [...subjectMap.entries()]
    .map(([label, seconds]) => ({ label, seconds }))
    .sort((a, b) => b.seconds - a.seconds)

  const activePlans = data.plans.filter((p) => p.createdAt < end)
  const donePlans = activePlans.filter((p) => p.status === 'done').length
  const planCompletionRate = activePlans.length ? Math.round((donePlans / activePlans.length) * 100) : 0

  const interruptionPenalty = Math.min(40, interruptions.length * 8)
  const continuityPenalty = sessions.length
    ? Math.round((1 - completedCount / sessions.length) * 30)
    : 0
  const volumeBonus = Math.min(10, Math.floor(totalSeconds / 600))
  const focusScore = sessions.length
    ? Math.max(
        0,
        Math.min(100, 100 - interruptionPenalty - continuityPenalty - (sessions.length ? 0 : 20) + volumeBonus - 10)
      )
    : 0

  const series = buildSeries(sessions, range, start, end, now)

  const daySet = new Set(data.sessions.map((s) => todayKey(s.startedAt)))
  let streak = 0
  for (let i = 0; i < 3650; i++) {
    const key = todayKey(now - i * 86400000)
    if (daySet.has(key)) streak++
    else if (i > 0) break
  }

  return {
    totalSeconds,
    sessionCount: sessions.length,
    completedCount,
    avgSeconds,
    interruptionCount: interruptions.length,
    reasons,
    apps,
    subjects,
    planCompletionRate,
    focusScore,
    scoreBreakdown: [
      { label: '基础分', value: '100' },
      { label: '分心/中断扣分', value: `-${interruptionPenalty}` },
      { label: '未完成会话扣分', value: `-${continuityPenalty}` },
      { label: '专注时长加分', value: `+${volumeBonus}` },
      { label: '基线调整', value: '-10' }
    ],
    series,
    streak,
    prevTotalSeconds: 0,
    prevFocusScore: 0
  }
}

function buildSeries(
  sessions: AppData['sessions'],
  range: RangeKey,
  start: number,
  end: number,
  now: number
): { label: string; seconds: number }[] {
  if (range === 'week') {
    const labels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
    return labels.map((label, idx) => {
      const s = start + idx * 86400000
      const e = s + 86400000
      return {
        label,
        seconds: sessions
          .filter((x) => x.startedAt >= s && x.startedAt < e)
          .reduce((sum, x) => sum + x.focusSeconds, 0)
      }
    })
  }
  if (range === 'day') {
    const slots = [
      { label: '凌晨', from: 0, to: 6 },
      { label: '上午', from: 6, to: 12 },
      { label: '下午', from: 12, to: 18 },
      { label: '晚上', from: 18, to: 24 }
    ]
    return slots.map((slot) => ({
      label: slot.label,
      seconds: sessions
        .filter((x) => {
          const h = new Date(x.startedAt).getHours()
          return h >= slot.from && h < slot.to
        })
        .reduce((sum, x) => sum + x.focusSeconds, 0)
    }))
  }
  const first = new Date(start)
  const weeks: { label: string; seconds: number }[] = []
  const totalDays = Math.ceil((end - start) / 86400000)
  const weekCount = Math.min(5, Math.ceil(totalDays / 7))
  for (let i = 0; i < weekCount; i++) {
    const s = start + i * 7 * 86400000
    const e = Math.min(end, s + 7 * 86400000)
    weeks.push({
      label: `第${i + 1}周`,
      seconds: sessions.filter((x) => x.startedAt >= s && x.startedAt < e).reduce((sum, x) => sum + x.focusSeconds, 0)
    })
  }
  void first
  void now
  return weeks
}

export function buildReviewSummary(data: AppData, range: RangeKey): string {
  const stats = computeStats(data, range, Date.now())
  const label = range === 'day' ? '今日' : range === 'week' ? '本周' : '本月'
  const lines = [
    `统计周期：${label}`,
    `总专注时长：${formatMinutes(stats.totalSeconds)}（${Math.round(stats.totalSeconds / 60)} 分钟）`,
    `会话数：${stats.sessionCount}，完成：${stats.completedCount}，平均单次：${formatMinutes(stats.avgSeconds)}`,
    `分心/中断次数：${stats.interruptionCount}`,
    `专注指数：${stats.focusScore}`,
    `计划完成率：${stats.planCompletionRate}%`,
    `连续学习天数：${stats.streak} 天`
  ]
  if (stats.reasons.length) {
    lines.push('中断原因分布：' + stats.reasons.map((r) => `${r.label}×${r.count}`).join('、'))
  }
  if (stats.subjects.length) {
    lines.push(
      '科目专注分布：' +
        stats.subjects.map((s) => `${s.label} ${Math.round(s.seconds / 60)} 分钟`).join('、')
    )
  }
  if (stats.sessionCount === 0) {
    lines.push('当前周期没有任何专注记录，请不要虚构数据，直接说明暂无记录并给出开始学习的建议。')
  }
  return lines.join('\n')
}

export function normalizePriority(value: unknown): Priority {
  if (value === 'high' || value === '高') return 'high'
  if (value === 'low' || value === '低') return 'low'
  return 'medium'
}

export function parsePlanDrafts(text: string): PlanDraft[] {
  let raw = text.trim()
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fence) raw = fence[1].trim()
  const startIdx = raw.search(/[[{]/)
  if (startIdx < 0) return []
  const open = raw[startIdx]
  const endIdx = raw.lastIndexOf(open === '[' ? ']' : '}')
  if (endIdx < startIdx) return []
  raw = raw.slice(startIdx, endIdx + 1)
  try {
    const parsed: unknown = JSON.parse(raw)
    const list: unknown[] = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { plans?: unknown[] }).plans)
        ? (parsed as { plans: unknown[] }).plans
        : []
    const drafts: PlanDraft[] = []
    for (const item of list.slice(0, 20)) {
      if (!item || typeof item !== 'object') continue
      const obj = item as Record<string, unknown>
      const title = String(obj.title ?? obj.name ?? '').trim()
      if (!title) continue
      const targetRaw = Number(obj.targetMinutes ?? obj.minutes ?? 60)
      const targetMinutes = Number.isFinite(targetRaw) ? Math.min(720, Math.max(15, Math.round(targetRaw))) : 60
      const dueRaw = typeof obj.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.dueDate) ? obj.dueDate : ''
      const dueDate = dueRaw || todayKey(Date.now() + 7 * 86400000)
      const subtasksRaw = Array.isArray(obj.subtasks) ? obj.subtasks : []
      const subtasks = subtasksRaw
        .map((x) => (typeof x === 'string' ? x : x && typeof x === 'object' ? String((x as { title?: unknown }).title ?? '') : ''))
        .map((x) => x.trim())
        .filter(Boolean)
        .slice(0, 20)
      drafts.push({
        title,
        subject: String(obj.subject ?? '通用').trim() || '通用',
        targetMinutes,
        dueDate,
        priority: normalizePriority(obj.priority),
        notes: String(obj.notes ?? obj.description ?? '').trim(),
        subtasks
      })
    }
    return drafts
  } catch {
    return []
  }
}

export function draftToCard(draft: PlanDraft): PlanCard {
  const now = Date.now()
  return {
    id: uid('plan'),
    title: draft.title,
    subject: draft.subject,
    targetMinutes: draft.targetMinutes,
    dueDate: draft.dueDate,
    priority: draft.priority,
    notes: draft.notes,
    status: 'todo',
    subtasks: draft.subtasks.map((t) => ({ id: uid('sub'), title: t, done: false })),
    repeat: 'none',
    createdAt: now,
    updatedAt: now
  }
}

export function csvFromData(data: AppData): string {
  const rows: string[][] = [['开始时间', '结束时间', '计划卡片', '科目', '计划时长(秒)', '实际专注(秒)', '是否完成', '中断次数', '结束原因', '深度专注']]
  const planMap = new Map(data.plans.map((p) => [p.id, p.title]))
  for (const s of [...data.sessions].sort((a, b) => a.startedAt - b.startedAt)) {
    rows.push([
      new Date(s.startedAt).toLocaleString('zh-CN'),
      new Date(s.endedAt).toLocaleString('zh-CN'),
      s.cardId ? (planMap.get(s.cardId) ?? '已删除卡片') : '全局会话',
      s.subject ?? '',
      String(s.plannedSeconds),
      String(s.focusSeconds),
      s.completed ? '是' : '否',
      String(s.interruptions),
      s.endedReason ?? '',
      s.deepFocus ? '是' : '否'
    ])
  }
  return rows
    .map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(','))
    .join('\r\n')
}

export function interruptionsForSession(list: InterruptionEvent[], sessionId: string): InterruptionEvent[] {
  return list.filter((i) => i.sessionId === sessionId)
}
