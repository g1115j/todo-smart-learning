import type { AppData, RangeKey } from './types'
import { computeStats, formatMinutes, todayKey } from './domain'

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function rangeTitle(range: RangeKey): string {
  return range === 'day' ? '学习日报' : range === 'week' ? '学习周报' : '学习月报'
}

export function reportFileName(range: RangeKey, now: number = Date.now()): string {
  const prefix = range === 'day' ? 'daily' : range === 'week' ? 'weekly' : 'monthly'
  return `learning-${prefix}-report-${todayKey(now)}`
}

function suggestionsFor(stats: ReturnType<typeof computeStats>): string[] {
  const list: string[] = []
  if (stats.sessionCount === 0) {
    list.push('本周期暂无专注记录，建议先创建一张计划卡片并完成一次 25 分钟的专注会话。')
    return list
  }
  if (stats.interruptionCount === 0) {
    list.push('本周期没有分心/中断记录，专注状态保持良好，继续保持当前节奏。')
  } else if (stats.interruptionCount >= 3) {
    list.push(
      `本周期共记录 ${stats.interruptionCount} 次分心/中断，建议在开始专注前关闭或退出高频分心应用：${
        stats.apps.slice(0, 3).map((a) => a.label).join('、') || '未知应用'
      }。`
    )
  }
  const completion =
    stats.sessionCount > 0 ? Math.round((stats.completedCount / stats.sessionCount) * 100) : 0
  if (completion < 70) {
    list.push(`会话完成率 ${completion}%，建议把单次专注时长调短到更容易完成的区间，再逐步延长。`)
  }
  if (stats.planCompletionRate < 60 && stats.sessionCount > 0) {
    list.push(`计划完成率 ${stats.planCompletionRate}%，建议每天优先推进 1–2 张高优先级卡片，减少同时进行的计划数量。`)
  }
  const topSubject = stats.subjects[0]
  if (topSubject && stats.totalSeconds > 0) {
    const share = Math.round((topSubject.seconds / stats.totalSeconds) * 100)
    if (share >= 80 && stats.subjects.length < 2) {
      list.push(`本周期专注集中在「${topSubject.label}」（占 ${share}%），可适当为其他科目安排固定时间。`)
    }
  }
  if (stats.prevTotalSeconds > 0) {
    const delta = Math.round(((stats.totalSeconds - stats.prevTotalSeconds) / stats.prevTotalSeconds) * 100)
    if (delta >= 10) list.push(`专注时长较上一周期增长 ${delta}%，进步明显，可以保持当前计划安排。`)
    else if (delta <= -10) list.push(`专注时长较上一周期下降 ${Math.abs(delta)}%，建议检查计划卡片的目标时长是否过高。`)
  }
  if (list.length === 0) {
    list.push('本周期专注节奏稳定，建议保持每日固定时间段的专注习惯，并在周中检查计划进度。')
  }
  return list
}

export function buildReportHtml(data: AppData, range: RangeKey = 'week', now: number = Date.now()): string {
  const stats = computeStats(data, range, now)
  const title = rangeTitle(range)
  const maxSeries = Math.max(1, ...stats.series.map((s) => s.seconds))
  const maxSubject = Math.max(1, ...stats.subjects.map((s) => s.seconds))
  const deltaPct =
    stats.prevTotalSeconds > 0
      ? Math.round(((stats.totalSeconds - stats.prevTotalSeconds) / stats.prevTotalSeconds) * 100)
      : null
  const deltaText =
    deltaPct === null
      ? '上一周期无记录'
      : deltaPct >= 0
        ? `较上一周期 +${deltaPct}%`
        : `较上一周期 ${deltaPct}%`
  const suggestions = suggestionsFor(stats)

  const kpi = (label: string, value: string, sub = ''): string =>
    `<div class="kpi"><div class="kpi-label">${esc(label)}</div><div class="kpi-value">${esc(value)}</div>${
      sub ? `<div class="kpi-sub">${esc(sub)}</div>` : ''
    }</div>`

  const seriesBars = stats.series
    .map(
      (s) =>
        `<div class="bar-col"><div class="bar-val">${s.seconds > 0 ? Math.round(s.seconds / 60) + 'm' : ''}</div>` +
        `<div class="bar-track"><div class="bar-fill" style="height:${Math.round((s.seconds / maxSeries) * 100)}%"></div></div>` +
        `<div class="bar-label">${esc(s.label)}</div></div>`
    )
    .join('')

  const scoreRows = stats.scoreBreakdown
    .map((b) => `<tr><td>${esc(b.label)}</td><td class="num">${esc(b.value)}</td></tr>`)
    .join('')

  const subjectRows =
    stats.subjects.length === 0
      ? '<tr><td colspan="3" class="muted">暂无科目数据</td></tr>'
      : stats.subjects
          .map(
            (s) =>
              `<tr><td>${esc(s.label)}</td><td class="num">${Math.round(s.seconds / 60)} 分钟</td><td>` +
              `<div class="hbar"><div class="hbar-fill" style="width:${Math.round((s.seconds / maxSubject) * 100)}%"></div></div></td></tr>`
          )
          .join('')

  const interruptionRows =
    stats.reasons.length === 0
      ? '<tr><td colspan="2" class="muted">本周期没有中断记录</td></tr>'
      : stats.reasons.map((r) => `<tr><td>${esc(r.label)}</td><td class="num">${r.count} 次</td></tr>`).join('') +
        stats.apps
          .slice(0, 6)
          .map((a) => `<tr><td class="muted">应用：${esc(a.label)}</td><td class="num">${a.count} 次</td></tr>`)
          .join('')

  const suggestionHtml = suggestions.map((s) => `<li>${esc(s)}</li>`).join('')

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<title>TODO 智能学习分析系统 · ${esc(title)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 32px 40px; background: #ffffff; color: #1b2430; font-family: 'Microsoft YaHei', 'PingFang SC', 'Segoe UI', sans-serif; width: 820px; }
  h1 { margin: 0 0 4px; font-size: 26px; }
  h2 { margin: 0 0 12px; font-size: 16px; color: #0f5132; border-left: 4px solid #12a36b; padding-left: 8px; }
  .meta { color: #5b6b80; font-size: 12px; margin-bottom: 22px; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
  .kpi { border: 1px solid #dbe3ec; border-radius: 10px; padding: 12px 14px; background: #f8fafc; }
  .kpi-label { font-size: 12px; color: #5b6b80; }
  .kpi-value { font-size: 22px; font-weight: 700; margin-top: 4px; }
  .kpi-sub { font-size: 11px; color: #6b7c93; margin-top: 2px; }
  .panel { border: 1px solid #dbe3ec; border-radius: 10px; padding: 16px 18px; margin-bottom: 18px; page-break-inside: avoid; }
  .bar-chart { display: flex; align-items: flex-end; gap: 14px; height: 170px; padding-top: 8px; }
  .bar-col { flex: 1; display: flex; flex-direction: column; align-items: center; height: 100%; }
  .bar-val { font-size: 11px; color: #5b6b80; height: 16px; }
  .bar-track { flex: 1; width: 60%; max-width: 42px; display: flex; align-items: flex-end; background: #eef3f8; border-radius: 6px; overflow: hidden; }
  .bar-fill { width: 100%; background: linear-gradient(180deg, #19b57a, #0e8f62); border-radius: 6px 6px 0 0; min-height: 2px; }
  .bar-label { font-size: 11px; color: #5b6b80; margin-top: 6px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  td, th { border-bottom: 1px solid #e8eef4; padding: 7px 4px; text-align: left; }
  th { color: #5b6b80; font-weight: 600; font-size: 12px; }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
  .muted { color: #6b7c93; }
  .hbar { height: 8px; background: #eef3f8; border-radius: 999px; overflow: hidden; min-width: 120px; }
  .hbar-fill { height: 100%; background: #19b57a; border-radius: 999px; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  .score { font-size: 40px; font-weight: 800; color: #0e8f62; margin-bottom: 6px; }
  .suggestions { margin: 0; padding-left: 20px; font-size: 13px; line-height: 1.9; }
  .foot { margin-top: 22px; color: #7b8a9e; font-size: 11px; border-top: 1px solid #e8eef4; padding-top: 10px; }
  @page { size: A4; margin: 12mm; }
</style>
</head>
<body>
  <h1>TODO 智能学习分析系统 · ${esc(title)}</h1>
  <div class="meta">统计周期：${range === 'day' ? '今日' : range === 'week' ? '本周' : '本月'} · 生成时间：${esc(
    new Date(now).toLocaleString('zh-CN')
  )} · 数据来源：本机专注会话记录</div>

  <div class="kpis">
    ${kpi('总专注时长', formatMinutes(stats.totalSeconds), deltaText)}
    ${kpi('会话数', String(stats.sessionCount), `完成 ${stats.completedCount} 次`)}
    ${kpi('平均单次时长', formatMinutes(stats.avgSeconds), `专注指数 ${stats.focusScore} / 100`)}
    ${kpi('分心/中断', `${stats.interruptionCount} 次`, `计划完成率 ${stats.planCompletionRate}% · 连续 ${stats.streak} 天`)}
  </div>

  <div class="panel">
    <h2>专注时长趋势</h2>
    <div class="bar-chart">${seriesBars}</div>
  </div>

  <div class="cols">
    <div class="panel">
      <h2>专注指数构成</h2>
      <div class="score">${stats.focusScore} <span style="font-size:13px;color:#5b6b80">/ 100</span></div>
      <table><tbody>${scoreRows}</tbody></table>
    </div>
    <div class="panel">
      <h2>科目专注分布</h2>
      <table>
        <thead><tr><th>科目</th><th class="num">时长</th><th>占比</th></tr></thead>
        <tbody>${subjectRows}</tbody>
      </table>
    </div>
  </div>

  <div class="panel">
    <h2>中断原因与分心应用</h2>
    <table>
      <thead><tr><th>项目</th><th class="num">次数</th></tr></thead>
      <tbody>${interruptionRows}</tbody>
    </table>
  </div>

  <div class="panel">
    <h2>改进建议（基于本周期真实数据自动生成）</h2>
    <ul class="suggestions">${suggestionHtml}</ul>
  </div>

  <div class="foot">本报告由 TODO 智能学习分析系统在本机生成，学习行为数据未上传任何服务器；仅统计时长、中断与科目分布，不包含窗口标题原文与键盘输入。</div>
</body>
</html>`
}
