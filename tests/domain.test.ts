import { describe, expect, it } from 'vitest'
import {
  buildReviewSummary,
  classifyForeground,
  computeStats,
  countExemptionsToday,
  createDefaultData,
  csvFromData,
  draftToCard,
  ensureRecurringInstances,
  formatClock,
  formatMinutes,
  interruptionsForSession,
  isWithinDnd,
  normalizePriority,
  parsePlanDrafts,
  pruneOldData,
  todayKey,
  uid,
  weekEndKeyOf,
  weekStartKey
} from '../src/shared/domain'
import { buildReportHtml, reportFileName } from '../src/shared/report'
import { THEME_OPTIONS, isValidTheme, resolveTheme } from '../src/shared/theme'
import type { AppData, CategoryRule, FocusSession, PlanCard } from '../src/shared/types'

const NOW = new Date(2026, 11, 16, 10, 0, 0).getTime() // 2026-12-16 周三

function session(partial: Partial<FocusSession> & { id: string; startedAt: number }): FocusSession {
  return {
    endedAt: partial.startedAt + 1500000,
    plannedSeconds: 1500,
    focusSeconds: 1500,
    completed: true,
    interruptions: 0,
    deepFocus: true,
    ...partial
  }
}

function plan(partial: Partial<PlanCard> & { id: string; title: string }): PlanCard {
  return {
    subject: '通用',
    targetMinutes: 60,
    dueDate: '2026-12-16',
    priority: 'medium',
    notes: '',
    status: 'todo',
    subtasks: [],
    repeat: 'none',
    createdAt: NOW - 86400000,
    updatedAt: NOW - 86400000,
    ...partial
  }
}

function sampleData(): AppData {
  const base = createDefaultData()
  const todayStart = new Date(2026, 11, 16, 9, 0, 0).getTime()
  const yesterdayStart = new Date(2026, 11, 15, 10, 0, 0).getTime()
  return {
    ...base,
    plans: [
      plan({ id: 'p1', title: '复习高数', subject: '数学', targetMinutes: 60, status: 'done' }),
      plan({ id: 'p2', title: '背单词', subject: '英语', status: 'doing' })
    ],
    sessions: [
      session({ id: 's1', cardId: 'p1', subject: '数学', startedAt: todayStart, focusSeconds: 1500 }),
      session({
        id: 's2',
        cardId: 'p2',
        subject: '英语',
        startedAt: yesterdayStart,
        focusSeconds: 600,
        completed: false
      })
    ],
    interruptions: [
      { id: 'i1', sessionId: 's1', at: todayStart + 60000, appName: 'steam', reason: '分心应用：内置规则：分心应用' },
      { id: 'i2', sessionId: 's2', at: yesterdayStart + 60000, appName: 'wechat', reason: '分心应用：内置规则：分心应用' }
    ]
  }
}

describe('基础工具函数', () => {
  it('生成唯一 id 与日期键', () => {
    expect(uid('plan')).toMatch(/^plan_/)
    expect(uid('plan')).not.toBe(uid('plan'))
    expect(todayKey(NOW)).toBe('2026-12-16')
  })

  it('格式化时钟与分钟', () => {
    expect(formatClock(0)).toBe('00:00')
    expect(formatClock(65)).toBe('01:05')
    expect(formatClock(3661)).toBe('1:01:01')
    expect(formatClock(-5)).toBe('00:00')
    expect(formatMinutes(120)).toBe('2 分钟')
    expect(formatMinutes(3600)).toBe('1 小时')
    expect(formatMinutes(3900)).toBe('1 小时 5 分钟')
  })

  it('默认数据包含全部 v0.3 字段', () => {
    const d = createDefaultData()
    expect(d.exemptions).toEqual([])
    expect(d.settings.theme).toBe('dark')
    expect(d.settings.minimizeToTray).toBe(true)
    expect(d.settings.exemptionDailyQuota).toBe(2)
    expect(d.settings.globalShortcut).toBe('CommandOrControl+Alt+F')
  })

  it('计算周起止日期键', () => {
    expect(weekStartKey(NOW)).toBe('2026-12-14')
    expect(weekEndKeyOf(NOW)).toBe('2026-12-20')
  })

  it('规范化优先级', () => {
    expect(normalizePriority('high')).toBe('high')
    expect(normalizePriority('高')).toBe('high')
    expect(normalizePriority('low')).toBe('low')
    expect(normalizePriority('低')).toBe('low')
    expect(normalizePriority('middle')).toBe('medium')
    expect(normalizePriority(null)).toBe('medium')
  })

  it('判断免打扰时段（含跨午夜与非法输入）', () => {
    const at = (h: number, m: number): number => new Date(2026, 11, 16, h, m, 0).getTime()
    expect(isWithinDnd('22:00', '08:00', at(23, 30))).toBe(true)
    expect(isWithinDnd('22:00', '08:00', at(7, 59))).toBe(true)
    expect(isWithinDnd('22:00', '08:00', at(8, 0))).toBe(false)
    expect(isWithinDnd('22:00', '08:00', at(14, 0))).toBe(false)
    expect(isWithinDnd('12:00', '14:00', at(13, 0))).toBe(true)
    expect(isWithinDnd('12:00', '14:00', at(14, 0))).toBe(false)
    expect(isWithinDnd('09:00', '09:00', at(9, 0))).toBe(false)
    expect(isWithinDnd('bad', '08:00', at(1, 0))).toBe(false)
    expect(isWithinDnd('25:00', '08:00', at(1, 0))).toBe(false)
  })
})

describe('色调主题', () => {
  it('提供深色/蓝白/灰白/浅色调/护眼绿五种色调', () => {
    expect(THEME_OPTIONS.map((t) => t.value)).toEqual(['dark', 'blue', 'gray', 'light', 'green'])
    expect(THEME_OPTIONS.map((t) => t.label)).toEqual(['深色', '蓝白', '灰白', '浅色调', '护眼绿'])
    for (const opt of THEME_OPTIONS) {
      expect(opt.dot).toContain('linear-gradient')
      expect(opt.preview).toContain('linear-gradient')
    }
  })

  it('校验主题值并解析 system 主题', () => {
    expect(isValidTheme('blue')).toBe(true)
    expect(isValidTheme('green')).toBe(true)
    expect(isValidTheme('light')).toBe(true)
    expect(isValidTheme('gray')).toBe(true)
    expect(isValidTheme('dark')).toBe(true)
    expect(isValidTheme('purple')).toBe(false)
    expect(isValidTheme(undefined)).toBe(false)
    expect(resolveTheme('green', false)).toBe('green')
    expect(resolveTheme('blue', true)).toBe('blue')
    expect(resolveTheme('system', true)).toBe('light')
    expect(resolveTheme('system', false)).toBe('dark')
    expect(resolveTheme('unknown' as never, true)).toBe('dark')
    expect(resolveTheme(undefined, false)).toBe('dark')
  })
})

describe('前台应用分类', () => {
  const rules: CategoryRule[] = [
    { id: 'r1', pattern: 'notion', target: 'app', category: 'productive', note: '' },
    { id: 'r2', pattern: '抖音', target: 'title', category: 'distracting', note: '' },
    { id: 'r3', pattern: '空白', target: 'app', category: 'neutral', note: '' }
  ]

  it('空应用名按中性处理', () => {
    expect(classifyForeground('', 'x', rules, []).category).toBe('neutral')
  })

  it('白名单应用优先放行', () => {
    const r = classifyForeground('Steam.exe', 'Steam', rules, ['steam'])
    expect(r.category).toBe('productive')
    expect(r.reason).toContain('白名单')
  })

  it('自定义规则按应用名或标题匹配，空规则跳过', () => {
    expect(classifyForeground('Notion', 'x', rules, []).reason).toContain('自定义规则')
    expect(classifyForeground('chrome', '我在看抖音', rules, []).category).toBe('distracting')
    expect(
      classifyForeground('foo', 'foo', [{ ...rules[2], pattern: '   ' }], []).reason
    ).toBe('未命中内置规则')
  })

  it('浏览器按标题关键词判断，未命中为中性', () => {
    expect(classifyForeground('chrome', '哔哩哔哩 (゜-゜)つロ', [], []).category).toBe('distracting')
    expect(classifyForeground('msedge', 'GitHub - 学习仓库', [], []).category).toBe('productive')
    expect(classifyForeground('firefox', '空白标签页', [], []).category).toBe('neutral')
  })

  it('内置分心/学习应用与标题关键词', () => {
    expect(classifyForeground('steam', 'Steam', [], []).category).toBe('distracting')
    expect(classifyForeground('WINWORD', '论文.docx', [], []).category).toBe('productive')
    expect(classifyForeground('unknownapp', '今晚直播', [], []).category).toBe('distracting')
    expect(classifyForeground('unknownapp', '知网文献', [], []).category).toBe('productive')
    expect(classifyForeground('unknownapp', '计算器', [], []).category).toBe('neutral')
  })
})

describe('周期重复计划模板', () => {
  it('每日/每周模板自动生成实例且不重复生成', () => {
    const data: AppData = {
      ...createDefaultData(),
      plans: [
        plan({
          id: 'tpl-daily',
          title: '每日背单词',
          repeat: 'daily',
          subtasks: [{ id: 'st1', title: 'Unit 1', done: true }]
        }),
        plan({ id: 'tpl-weekly', title: '每周复盘', repeat: 'weekly', dueDate: '2026-12-12' })
      ]
    }
    const next = ensureRecurringInstances(data, NOW)
    expect(next.plans).toHaveLength(4)
    const daily = next.plans.find((p) => p.templateId === 'tpl-daily')
    expect(daily?.dueDate).toBe('2026-12-16')
    expect(daily?.instanceKey).toBe('2026-12-16')
    expect(daily?.status).toBe('todo')
    expect(daily?.repeat).toBe('none')
    expect(daily?.subtasks[0].done).toBe(false)
    expect(daily?.subtasks[0].id).not.toBe('st1')
    const weekly = next.plans.find((p) => p.templateId === 'tpl-weekly')
    expect(weekly?.dueDate).toBe('2026-12-20')
    expect(weekly?.instanceKey).toBe('2026-12-14')

    // 同一天再次调用不会重复生成
    expect(ensureRecurringInstances(next, NOW)).toBe(next)
    // 次日只补生成每日实例，不影响已生成的历史实例
    const tomorrow = NOW + 86400000
    const nextDay = ensureRecurringInstances(next, tomorrow)
    expect(nextDay.plans.filter((p) => p.templateId === 'tpl-daily')).toHaveLength(2)
    expect(nextDay.plans.filter((p) => p.templateId === 'tpl-weekly')).toHaveLength(1)
  })

  it('关闭重复后不再生成新实例，无模板时原样返回', () => {
    const base = createDefaultData()
    expect(ensureRecurringInstances(base, NOW)).toBe(base)
    const stopped: AppData = {
      ...base,
      plans: [plan({ id: 'p1', title: '普通卡片', repeat: 'none' })]
    }
    expect(ensureRecurringInstances(stopped, NOW)).toBe(stopped)
  })
})

describe('临时豁免配额与数据清理', () => {
  it('按自然日统计临时豁免次数', () => {
    const data: AppData = {
      ...createDefaultData(),
      exemptions: [
        { id: 'e1', sessionId: 's1', at: NOW, date: '2026-12-16', appName: 'wechat', reason: '看通知' },
        { id: 'e2', sessionId: 's2', at: NOW, date: '2026-12-16', appName: 'chrome', reason: '查资料' },
        { id: 'e3', sessionId: 's3', at: NOW - 86400000, date: '2026-12-15', appName: 'qq', reason: '联系同学' }
      ]
    }
    expect(countExemptionsToday(data, NOW)).toBe(2)
    expect(countExemptionsToday(createDefaultData(), NOW)).toBe(0)
  })

  it('按保留天数清理过期会话、中断与豁免', () => {
    const old = NOW - 400 * 86400000
    const data: AppData = {
      ...createDefaultData(),
      settings: { ...createDefaultData().settings, dataRetentionDays: 365 },
      sessions: [
        session({ id: 'old', startedAt: old }),
        session({ id: 'new', startedAt: NOW - 86400000 })
      ],
      interruptions: [
        { id: 'i-old', sessionId: 'old', at: old, appName: 'steam', reason: 'x' },
        { id: 'i-new', sessionId: 'new', at: NOW - 86400000, appName: 'steam', reason: 'x' }
      ],
      exemptions: [
        { id: 'e-old', sessionId: 'old', at: old, date: '2025-11-11', appName: 'qq', reason: 'x' },
        { id: 'e-new', sessionId: 'new', at: NOW - 86400000, date: '2026-12-15', appName: 'qq', reason: 'x' }
      ]
    }
    const next = pruneOldData(data, NOW)
    expect(next.sessions.map((s) => s.id)).toEqual(['new'])
    expect(next.interruptions.map((i) => i.id)).toEqual(['i-new'])
    expect(next.exemptions.map((e) => e.id)).toEqual(['e-new'])
    // 无需清理时返回原对象
    expect(pruneOldData(next, NOW)).toBe(next)
  })
})

describe('专注统计 computeStats', () => {
  const data = sampleData()

  it('日统计包含科目、中断、计划完成率与上一周期对比', () => {
    const stats = computeStats(data, 'day', NOW)
    expect(stats.totalSeconds).toBe(1500)
    expect(stats.sessionCount).toBe(1)
    expect(stats.completedCount).toBe(1)
    expect(stats.avgSeconds).toBe(1500)
    expect(stats.interruptionCount).toBe(1)
    expect(stats.reasons[0].count).toBe(1)
    expect(stats.apps[0].label).toBe('steam')
    expect(stats.subjects).toEqual([{ label: '数学', seconds: 1500 }])
    expect(stats.planCompletionRate).toBe(50)
    expect(stats.focusScore).toBeGreaterThan(0)
    expect(stats.scoreBreakdown).toHaveLength(5)
    expect(stats.series.map((s) => s.label)).toEqual(['凌晨', '上午', '下午', '晚上'])
    expect(stats.series[1].seconds).toBe(1500)
    expect(stats.streak).toBe(2)
    expect(stats.prevTotalSeconds).toBe(600)
    expect(stats.prevFocusScore).toBeGreaterThan(0)
  })

  it('周统计聚合本周会话并生成周一至周日序列', () => {
    const stats = computeStats(data, 'week', NOW)
    expect(stats.totalSeconds).toBe(2100)
    expect(stats.sessionCount).toBe(2)
    expect(stats.completedCount).toBe(1)
    expect(stats.interruptionCount).toBe(2)
    expect(stats.series.map((s) => s.label)).toEqual(['周一', '周二', '周三', '周四', '周五', '周六', '周日'])
    expect(stats.series[1].seconds).toBe(600)
    expect(stats.series[2].seconds).toBe(1500)
    expect(stats.prevTotalSeconds).toBe(0)
  })

  it('月统计生成周序列并按发生时间统计', () => {
    const stats = computeStats(data, 'month', NOW)
    expect(stats.totalSeconds).toBe(2100)
    expect(stats.sessionCount).toBe(2)
    expect(stats.series.length).toBeGreaterThan(0)
    expect(stats.series[0].label).toBe('第1周')
    const total = stats.series.reduce((sum, s) => sum + s.seconds, 0)
    expect(total).toBe(2100)
  })

  it('无会话时返回零值且不出现负分', () => {
    const empty = computeStats(createDefaultData(), 'week', NOW)
    expect(empty.sessionCount).toBe(0)
    expect(empty.focusScore).toBe(0)
    expect(empty.avgSeconds).toBe(0)
    expect(empty.streak).toBe(0)
    expect(empty.prevTotalSeconds).toBe(0)
  })
})

describe('AI 复盘摘要与计划解析', () => {
  it('复盘摘要引用真实统计并提示无数据', () => {
    const summary = buildReviewSummary(sampleData(), 'week')
    expect(summary).toContain('统计周期：本周')
    expect(summary).toContain('总专注时长：35 分钟')
    expect(summary).toContain('分心/中断次数：2')
    expect(summary).toContain('科目专注分布')
    const empty = buildReviewSummary(createDefaultData(), 'day')
    expect(empty).toContain('当前周期没有任何专注记录')
    expect(buildReviewSummary(sampleData(), 'month')).toContain('统计周期：本月')
  })

  it('解析带代码块标记的 JSON 计划数组', () => {
    const text =
      '```json\n[{"title":" 复习高数 ","subject":"数学","targetMinutes":5000,"dueDate":"2026-12-20","priority":"高","notes":"n","subtasks":["a",{"title":"b"},1]}]\n```'
    const drafts = parsePlanDrafts(text)
    expect(drafts).toHaveLength(1)
    expect(drafts[0].title).toBe('复习高数')
    expect(drafts[0].targetMinutes).toBe(720)
    expect(drafts[0].dueDate).toBe('2026-12-20')
    expect(drafts[0].priority).toBe('high')
    expect(drafts[0].subtasks).toEqual(['a', 'b'])
  })

  it('解析对象包裹的 plans 字段并补齐默认值', () => {
    const text = '```json\n{"plans":[{"name":"背单词","minutes":5,"dueDate":"bad"},{"title":""}]}\n```'
    const drafts = parsePlanDrafts(text)
    expect(drafts).toHaveLength(1)
    expect(drafts[0].title).toBe('背单词')
    expect(drafts[0].targetMinutes).toBe(15)
    expect(drafts[0].subject).toBe('通用')
    expect(drafts[0].priority).toBe('medium')
    expect(drafts[0].dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('非法或不含 JSON 的输出返回空数组', () => {
    expect(parsePlanDrafts('抱歉我无法完成')).toEqual([])
    expect(parsePlanDrafts('[{"title":"x"')).toEqual([])
    expect(parsePlanDrafts('{bad json}')).toEqual([])
  })

  it('计划草案转卡片并保留子任务', () => {
    const card = draftToCard({
      title: '计划',
      subject: '数学',
      targetMinutes: 45,
      dueDate: '2026-12-18',
      priority: 'medium',
      notes: '',
      subtasks: ['t1', 't2']
    })
    expect(card.id).toMatch(/^plan_/)
    expect(card.repeat).toBe('none')
    expect(card.status).toBe('todo')
    expect(card.subtasks).toHaveLength(2)
    expect(card.subtasks[0].done).toBe(false)
  })
})

describe('CSV 导出与辅助函数', () => {
  it('CSV 包含表头与会话行并转义引号', () => {
    const csv = csvFromData(sampleData())
    const lines = csv.split('\r\n')
    expect(lines[0]).toContain('开始时间')
    expect(lines).toHaveLength(3)
    expect(csv).toContain('复习高数')
    const quoteCsv = csvFromData({
      ...createDefaultData(),
      sessions: [
        session({ id: 's', startedAt: NOW, endedReason: '带"引号"的原因' }),
        session({ id: 's2', startedAt: NOW + 1000 })
      ]
    })
    expect(quoteCsv).toContain('带""引号""的原因')
    expect(quoteCsv).toContain('全局会话')
  })

  it('按会话过滤中断事件', () => {
    expect(interruptionsForSession(sampleData().interruptions, 's1')).toHaveLength(1)
    expect(interruptionsForSession(sampleData().interruptions, 'none')).toHaveLength(0)
  })
})

describe('报表导出', () => {
  it('周报 HTML 包含真实指标、构成、建议与免责声明', () => {
    const html = buildReportHtml(sampleData(), 'week', NOW)
    expect(html).toContain('TODO 智能学习分析系统 · 学习周报')
    expect(html).toContain('总专注时长')
    expect(html).toContain('35 分钟')
    expect(html).toContain('专注指数构成')
    expect(html).toContain('数学')
    expect(html).toContain('改进建议')
    expect(html).toContain('数据未上传任何服务器')
  })

  it('无数据报表给出引导建议而不是虚构数据', () => {
    const html = buildReportHtml(createDefaultData(), 'day', NOW)
    expect(html).toContain('学习日报')
    expect(html).toContain('本周期暂无专注记录')
    expect(html).toContain('0 分钟')
  })

  it('报表文件名包含周期类型与日期标识', () => {
    expect(reportFileName('week', NOW)).toBe('learning-weekly-report-2026-12-16')
    expect(reportFileName('day', NOW)).toBe('learning-daily-report-2026-12-16')
    expect(reportFileName('month', NOW)).toBe('learning-monthly-report-2026-12-16')
  })
})
