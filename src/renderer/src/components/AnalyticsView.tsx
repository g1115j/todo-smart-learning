import { useMemo, useState } from 'react'
import type { AppData, RangeKey } from '../../../shared/types'
import { computeStats, csvFromData, formatMinutes, todayKey } from '../../../shared/domain'

interface Props {
  data: AppData
  onToast: (msg: string) => void
}

export default function AnalyticsView({ data, onToast }: Props): JSX.Element {
  const [range, setRange] = useState<RangeKey>('day')
  const [reportBusy, setReportBusy] = useState(false)
  const stats = useMemo(() => computeStats(data, range), [data, range])
  const maxSeries = Math.max(1, ...stats.series.map((s) => s.seconds))
  const maxSubject = Math.max(1, ...stats.subjects.map((s) => s.seconds))
  const prevDelta =
    stats.prevTotalSeconds > 0
      ? Math.round(((stats.totalSeconds - stats.prevTotalSeconds) / stats.prevTotalSeconds) * 100)
      : null

  const exportCsv = async (): Promise<void> => {
    const res = await window.api.exportCsv(csvFromData(data), `focus-report-${todayKey()}.csv`)
    if (res.ok) onToast('CSV 报表已导出')
    else if (!res.canceled) onToast(`导出失败：${res.error ?? '未知错误'}`)
  }

  const exportReport = async (kind: 'pdf' | 'image'): Promise<void> => {
    setReportBusy(true)
    const res = await window.api.exportReport(kind, data, 'week')
    setReportBusy(false)
    if (res.ok) onToast(`周报已导出：${res.path ?? ''}`)
    else if (!res.canceled) onToast(`导出失败：${res.error ?? '未知错误'}`)
  }

  return (
    <div className="view">
      <div className="view-head">
        <div>
          <h2>学习分析</h2>
          <p className="view-sub">所有数据均来自本地专注会话记录，仅采集时长、中断与科目分布，不保存窗口标题内容。</p>
        </div>
        <div className="inline-actions">
          <button className="btn" type="button" disabled={reportBusy} onClick={() => void exportReport('pdf')}>
            {reportBusy ? '导出中…' : '导出周报 PDF'}
          </button>
          <button className="btn" type="button" disabled={reportBusy} onClick={() => void exportReport('image')}>
            导出周报图片
          </button>
          <button className="btn" type="button" onClick={() => void exportCsv()}>
            导出 CSV 报表
          </button>
        </div>
      </div>

      <div className="tabs">
        {(
          [
            ['day', '今日'],
            ['week', '本周'],
            ['month', '本月']
          ] as [RangeKey, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={range === key ? 'tab tab-active' : 'tab'}
            onClick={() => setRange(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {stats.sessionCount === 0 ? (
        <div className="empty-state">
          <strong>当前周期暂无学习记录</strong>
          <span>完成一次专注会话后，这里会自动展示时长、专注指数、中断归因与科目分布。</span>
        </div>
      ) : (
        <>
          <div className="kpi-grid">
            <div className="kpi">
              <span className="kpi-label">总专注时长</span>
              <strong>{formatMinutes(stats.totalSeconds)}</strong>
              <span className="kpi-sub">
                {prevDelta === null
                  ? '上一周期无记录'
                  : prevDelta >= 0
                    ? `较上一周期 +${prevDelta}%`
                    : `较上一周期 ${prevDelta}%`}
              </span>
            </div>
            <div className="kpi">
              <span className="kpi-label">会话数</span>
              <strong>
                {stats.sessionCount}
                <small> 完成 {stats.completedCount}</small>
              </strong>
            </div>
            <div className="kpi">
              <span className="kpi-label">平均单次</span>
              <strong>{formatMinutes(stats.avgSeconds)}</strong>
            </div>
            <div className="kpi">
              <span className="kpi-label">专注指数</span>
              <strong>{stats.focusScore}<small> / 100</small></strong>
            </div>
            <div className="kpi">
              <span className="kpi-label">分心/中断</span>
              <strong>{stats.interruptionCount}<small> 次</small></strong>
            </div>
            <div className="kpi">
              <span className="kpi-label">计划完成率</span>
              <strong>{stats.planCompletionRate}<small>%</small></strong>
            </div>
            <div className="kpi">
              <span className="kpi-label">连续学习</span>
              <strong>{stats.streak}<small> 天</small></strong>
            </div>
          </div>

          <div className="analytics-grid">
            <section className="panel">
              <div className="panel-title">专注时长趋势</div>
              <div className="bar-chart">
                {stats.series.map((s) => (
                  <div key={s.label} className="bar-col">
                    <div className="bar-value">{s.seconds > 0 ? `${Math.round(s.seconds / 60)}m` : ''}</div>
                    <div className="bar-track">
                      <div className="bar-fill" style={{ height: `${Math.round((s.seconds / maxSeries) * 100)}%` }} />
                    </div>
                    <div className="bar-label">{s.label}</div>
                  </div>
                ))}
              </div>
            </section>

            <section className="panel">
              <div className="panel-title">专注指数构成</div>
              <div className="score-big">{stats.focusScore}</div>
              <div className="breakdown-list">
                {stats.scoreBreakdown.map((b) => (
                  <div key={b.label} className="breakdown-row">
                    <span>{b.label}</span>
                    <strong>{b.value}</strong>
                  </div>
                ))}
              </div>
            </section>

            <section className="panel">
              <div className="panel-title">科目专注分布</div>
              {stats.subjects.length === 0 ? (
                <div className="empty-mini">暂无科目数据</div>
              ) : (
                <div className="hbar-list">
                  {stats.subjects.map((s) => (
                    <div key={s.label} className="hbar-row">
                      <span className="hbar-label">{s.label}</span>
                      <div className="hbar-track">
                        <div className="hbar-fill" style={{ width: `${Math.round((s.seconds / maxSubject) * 100)}%` }} />
                      </div>
                      <span className="hbar-value">{Math.round(s.seconds / 60)}m</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="panel">
              <div className="panel-title">中断原因与分心应用</div>
              {stats.reasons.length === 0 ? (
                <div className="empty-mini">本周期没有中断记录，保持得很好。</div>
              ) : (
                <div className="reason-list">
                  {stats.reasons.map((r) => (
                    <div key={r.label} className="reason-row">
                      <span>{r.label}</span>
                      <strong>{r.count} 次</strong>
                    </div>
                  ))}
                  {stats.apps.length > 0 && (
                    <>
                      <div className="reason-divider" />
                      {stats.apps.slice(0, 6).map((a) => (
                        <div key={a.label} className="reason-row reason-app">
                          <span>{a.label}</span>
                          <strong>{a.count} 次</strong>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  )
}
