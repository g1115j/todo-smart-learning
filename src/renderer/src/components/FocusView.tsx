import { useEffect, useState } from 'react'
import type { ActiveTimer, AppData, AppSettings } from '../../../shared/types'
import { formatClock, formatMinutes, todayKey } from '../../../shared/domain'

interface Props {
  data: AppData
  timer: ActiveTimer | null
  onMutate: (fn: (d: AppData) => AppData) => void
  onStart: (cardId?: string) => void
  onTogglePause: () => void
  onEndEarly: (reason: string) => void
  onToast: (msg: string) => void
}

const END_REASONS = ['主动结束', '临时有事', '身体不适', '环境干扰', '其他原因']

export default function FocusView({
  data,
  timer,
  onMutate,
  onStart,
  onTogglePause,
  onEndEarly
}: Props): JSX.Element {
  const [selectedCard, setSelectedCard] = useState('')
  const [showEnd, setShowEnd] = useState(false)
  const [endReason, setEndReason] = useState(END_REASONS[0])
  const [now, setNow] = useState(Date.now())
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(Date.now())
      setTick((t) => t + 1)
    }, 1000)
    return () => window.clearInterval(id)
  }, [])

  const s = data.settings
  const cooldownLeft = Math.max(0, Math.ceil((s.cooldownUntil - now) / 1000))
  const update = (patch: Partial<AppSettings>): void => {
    onMutate((d) => ({ ...d, settings: { ...d.settings, ...patch } }))
  }

  const phasePercent = timer
    ? Math.min(
        100,
        Math.round(((timer.plannedPhaseSeconds - timer.remaining) / Math.max(1, timer.plannedPhaseSeconds)) * 100)
      )
    : 0

  const activeCard = timer?.cardId ? data.plans.find((p) => p.id === timer.cardId) : undefined
  const today = todayKey()
  const todaySessions = data.sessions
    .filter((x) => todayKey(x.startedAt) === today)
    .sort((a, b) => b.startedAt - a.startedAt)
  const todayFocusSeconds = todaySessions.reduce((sum, x) => sum + x.focusSeconds, 0)
  const planTitle = (cardId?: string): string => {
    if (!cardId) return '全局专注'
    return data.plans.find((p) => p.id === cardId)?.title ?? '已删除的计划卡片'
  }
  void tick

  return (
    <div className="view">
      <div className="view-head">
        <div>
          <h2>专注与锁机</h2>
          <p className="view-sub">
            番茄周期计时、深度专注遮罩与中断冷却。当前白名单 {s.whitelist.length} 个应用。
          </p>
        </div>
      </div>

      <div className="focus-layout">
        <section className="panel focus-panel">
          {timer ? (
            <div className="timer-active">
              <div className="timer-phase-row">
                <span className={timer.phase === 'focus' ? 'tag tag-live' : 'tag tag-break'}>
                  {timer.phase === 'focus' ? '专注中' : '休息中'}
                </span>
                <span className="timer-cycle">
                  第 {timer.cycle} / {timer.cycles} 个周期
                </span>
                {timer.deepFocus && <span className="tag tag-lock">深度专注锁机</span>}
                {!timer.running && <span className="tag tag-paused">已暂停</span>}
              </div>
              <div className="timer-display">{formatClock(timer.remaining)}</div>
              <div className="progress progress-large">
                <div
                  className={timer.phase === 'focus' ? 'progress-bar' : 'progress-bar progress-break'}
                  style={{ width: `${phasePercent}%` }}
                />
              </div>
              <div className="timer-meta">
                <span>
                  {timer.cardId ? `关联计划：${activeCard?.title ?? '未知卡片'}` : '未关联计划卡片'}
                </span>
                <span>已累计专注 {formatMinutes(timer.focusAccumSeconds)}</span>
                <span>本次中断 {timer.interruptions} 次</span>
              </div>
              <div className="timer-actions">
                <button className="btn btn-primary btn-large" type="button" onClick={onTogglePause}>
                  {timer.running ? '暂停' : '继续'}
                </button>
                <button
                  className="btn btn-danger btn-large"
                  type="button"
                  onClick={() => {
                    setEndReason(END_REASONS[0])
                    setShowEnd(true)
                  }}
                >
                  提前结束
                </button>
              </div>
              {timer.deepFocus && timer.phase === 'focus' && (
                <div className="timer-hint">
                  深度专注已开启：切换到非白名单的分心应用时会立即弹出全屏遮罩并记录中断；白名单应用不受影响。
                </div>
              )}
            </div>
          ) : (
            <div className="timer-setup">
              <h3>开始一次专注会话</h3>
              <div className="form-grid">
                <label className="field">
                  <span>关联计划卡片（可选）</span>
                  <select
                    className="input"
                    value={selectedCard}
                    onChange={(e) => setSelectedCard(e.target.value)}
                  >
                    <option value="">不关联（全局会话）</option>
                    {data.plans
                      .filter((p) => p.status !== 'done')
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}（{p.subject}）
                        </option>
                      ))}
                  </select>
                </label>
                <label className="field">
                  <span>专注时长（分钟）</span>
                  <input
                    className="input"
                    type="number"
                    min={5}
                    max={180}
                    value={s.focusMinutes}
                    onChange={(e) =>
                      update({ focusMinutes: Math.min(180, Math.max(5, Number(e.target.value) || 25)) })
                    }
                  />
                </label>
                <label className="field">
                  <span>休息时长（分钟）</span>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={60}
                    value={s.breakMinutes}
                    onChange={(e) =>
                      update({ breakMinutes: Math.min(60, Math.max(1, Number(e.target.value) || 5)) })
                    }
                  />
                </label>
                <label className="field">
                  <span>周期数</span>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={6}
                    value={s.cycles}
                    onChange={(e) =>
                      update({ cycles: Math.min(6, Math.max(1, Number(e.target.value) || 1)) })
                    }
                  />
                </label>
              </div>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={s.deepFocus}
                  onChange={(e) => update({ deepFocus: e.target.checked })}
                />
                <span>开启深度专注（锁机模式）</span>
              </label>
              {cooldownLeft > 0 && s.deepFocus && (
                <div className="warn-box">
                  冷却期剩余 {formatClock(cooldownLeft)}：上一次会话提前结束，冷却期内不可开启深度专注，可先关闭深度专注或等待冷却结束。
                </div>
              )}
              <div className="timer-actions">
                <button
                  className="btn btn-primary btn-large"
                  type="button"
                  disabled={cooldownLeft > 0 && s.deepFocus}
                  onClick={() => onStart(selectedCard || undefined)}
                >
                  开始专注
                </button>
              </div>
              <div className="timer-hint">
                默认专注 {s.focusMinutes} 分钟、休息 {s.breakMinutes} 分钟、共 {s.cycles} 个周期。可在“设置”中维护
                应用白名单与分心分类规则。
              </div>
            </div>
          )}
        </section>

        <aside className="focus-side">
          <section className="panel">
            <div className="panel-title">今日专注概览</div>
            <div className="stat-big">{formatMinutes(todayFocusSeconds)}</div>
            <div className="stat-sub">
              今日 {todaySessions.length} 次会话 · 完成 {todaySessions.filter((x) => x.completed).length} 次
            </div>
            {cooldownLeft > 0 && (
              <div className="cooldown-box">
                冷却期剩余 <strong>{formatClock(cooldownLeft)}</strong>
              </div>
            )}
          </section>
          <section className="panel">
            <div className="panel-title">今日会话记录</div>
            {todaySessions.length === 0 ? (
              <div className="empty-mini">今天还没有专注记录，开始第一段专注吧。</div>
            ) : (
              <div className="session-list">
                {todaySessions.map((x) => (
                  <div key={x.id} className="session-item">
                    <div>
                      <strong>{planTitle(x.cardId)}</strong>
                      <span className="session-time">
                        {new Date(x.startedAt).toLocaleTimeString('zh-CN', {
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                        {' · '}
                        {formatMinutes(x.focusSeconds)}
                      </span>
                    </div>
                    <div className="session-tags">
                      <span className={x.completed ? 'tag tag-done' : 'tag tag-paused'}>
                        {x.completed ? '完成' : x.endedReason || '中断'}
                      </span>
                      {x.interruptions > 0 && <span className="tag tag-priority-high">{x.interruptions} 次中断</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>

      {showEnd && timer && (
        <div className="modal-mask" onMouseDown={() => setShowEnd(false)}>
          <div className="modal modal-small" onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>确认提前结束本次专注？</h3>
              <button className="icon-btn" type="button" onClick={() => setShowEnd(false)}>
                ×
              </button>
            </div>
            <div className="modal-body">
              <p className="modal-text">
                提前结束会记录中断原因，并进入 {s.cooldownMinutes} 分钟冷却期（冷却期内不可重新开启深度专注）。
              </p>
              <label className="field">
                <span>中断原因</span>
                <select className="input" value={endReason} onChange={(e) => setEndReason(e.target.value)}>
                  {END_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="modal-foot">
              <button className="btn" type="button" onClick={() => setShowEnd(false)}>
                继续专注
              </button>
              <button
                className="btn btn-danger"
                type="button"
                onClick={() => {
                  setShowEnd(false)
                  onEndEarly(endReason)
                }}
              >
                确认结束
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
