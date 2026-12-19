import { useEffect, useRef, useState } from 'react'
import type { ActiveTimer, AppData, AppInfo, FocusSession } from '../../shared/types'
import { classifyForeground, createDefaultData, formatClock, todayKey, uid } from '../../shared/domain'
import PlansView from './components/PlansView'
import FocusView from './components/FocusView'
import AiView from './components/AiView'
import AnalyticsView from './components/AnalyticsView'
import SettingsView from './components/SettingsView'

type ViewKey = 'plans' | 'focus' | 'ai' | 'analytics' | 'settings'

const NAV: { key: ViewKey; code: string; label: string; desc: string }[] = [
  { key: 'plans', code: 'M1', label: '学习计划', desc: '计划卡片 · 看板 · 今日/本周' },
  { key: 'focus', code: 'M2', label: '专注锁机', desc: '番茄计时 · 深度专注 · 冷却' },
  { key: 'ai', code: 'M3', label: 'AI 助手', desc: '答疑 · 计划生成 · 复盘' },
  { key: 'analytics', code: 'M4', label: '学习分析', desc: '看板 · 专注指数 · 导出' },
  { key: 'settings', code: 'M5·M6', label: '提醒与设置', desc: '通知 · 白名单 · 备份' }
]

function mergeLoaded(loaded: AppData | null, hasKey: boolean): AppData {
  const base = createDefaultData()
  if (!loaded) {
    return { ...base, settings: { ...base.settings, ai: { ...base.settings.ai, apiKeyConfigured: hasKey } } }
  }
  const ls = loaded.settings
  return {
    version: base.version,
    plans: Array.isArray(loaded.plans) ? loaded.plans : [],
    sessions: Array.isArray(loaded.sessions) ? loaded.sessions : [],
    interruptions: Array.isArray(loaded.interruptions) ? loaded.interruptions : [],
    rules: Array.isArray(loaded.rules) ? loaded.rules : [],
    chat: Array.isArray(loaded.chat) ? loaded.chat : [],
    settings: {
      ...base.settings,
      ...ls,
      cooldownUntil: Number(ls?.cooldownUntil) || 0,
      whitelist: Array.isArray(ls?.whitelist) ? ls.whitelist : [],
      ai: {
        ...base.settings.ai,
        ...(ls?.ai ?? {}),
        apiKeyConfigured: hasKey
      }
    }
  }
}

export default function App(): JSX.Element {
  const [data, setData] = useState<AppData | null>(null)
  const [hasAiKey, setHasAiKey] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [view, setView] = useState<ViewKey>('plans')
  const [timer, setTimer] = useState<ActiveTimer | null>(null)
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [toast, setToast] = useState('')

  const toastTimerRef = useRef<number | undefined>(undefined)
  const lockVisibleRef = useRef(false)
  const lastInterruptRef = useRef<{ app: string; at: number } | null>(null)
  const notifiedReminderRef = useRef('')
  const stateRef = useRef<{ timer: ActiveTimer | null; data: AppData | null }>({ timer: null, data: null })
  stateRef.current = { timer, data }

  function showToast(msg: string): void {
    setToast(msg)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(''), 2800)
  }

  const mutate = (fn: (d: AppData) => AppData): void => {
    setData((prev) => (prev ? fn(prev) : prev))
  }

  useEffect(() => {
    let alive = true
    window.api
      .loadData()
      .then((res) => {
        if (!alive) return
        setHasAiKey(res.hasAiKey)
        setData(mergeLoaded(res.data, res.hasAiKey))
        setLoaded(true)
      })
      .catch(() => {
        if (!alive) return
        setData(mergeLoaded(null, false))
        setLoaded(true)
      })
    window.api
      .info()
      .then((i) => {
        if (alive) setInfo(i)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (!loaded || !data) return
    const id = window.setTimeout(() => {
      window.api.saveData(data).catch(() => showToast('本地保存失败，请检查磁盘权限'))
    }, 400)
    return () => window.clearTimeout(id)
  }, [data, loaded])

  function finishSession(t: ActiveTimer, completed: boolean, reason?: string): void {
    const end = Date.now()
    lockVisibleRef.current = false
    void window.api.lockHide()
    setTimer(null)
    setData((prev) => {
      if (!prev) return prev
      const card = t.cardId ? prev.plans.find((p) => p.id === t.cardId) : undefined
      const session: FocusSession = {
        id: t.sessionId,
        cardId: t.cardId,
        subject: card?.subject,
        startedAt: t.startedAt,
        endedAt: end,
        plannedSeconds: t.totalPlannedFocusSeconds,
        focusSeconds: Math.round(t.focusAccumSeconds),
        completed,
        endedReason: reason,
        interruptions: t.interruptions,
        deepFocus: t.deepFocus
      }
      return {
        ...prev,
        sessions: [...prev.sessions, session],
        settings: completed
          ? prev.settings
          : { ...prev.settings, cooldownUntil: Date.now() + prev.settings.cooldownMinutes * 60000 }
      }
    })
    showToast(completed ? '专注会话已完成并写入记录' : '已提前结束，进入冷却期')
    void window.api.notify(
      completed ? '专注会话完成' : '专注会话已结束',
      completed ? `本次专注 ${Math.max(1, Math.round(t.focusAccumSeconds / 60))} 分钟，做得不错。` : '已记录中断原因并进入冷却期。'
    )
  }

  // 计时器每秒递减
  useEffect(() => {
    if (!timer?.running) return
    const id = window.setInterval(() => {
      setTimer((prev) => {
        if (!prev || !prev.running) return prev
        const nextFocus =
          prev.phase === 'focus' ? prev.focusAccumSeconds + 1 : prev.focusAccumSeconds
        if (prev.remaining <= 1) {
          return { ...prev, remaining: 0, running: false, focusAccumSeconds: nextFocus }
        }
        return { ...prev, remaining: prev.remaining - 1, focusAccumSeconds: nextFocus }
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [timer?.running])

  // 阶段结束处理：专注→休息→下一周期，或完成整段会话
  useEffect(() => {
    if (!timer || timer.remaining > 0) return
    const settings = stateRef.current.data?.settings
    const focusSec = Math.max(5, settings?.focusMinutes ?? 25) * 60
    const breakSec = Math.max(1, settings?.breakMinutes ?? 5) * 60
    if (timer.phase === 'focus') {
      if (timer.cycle < timer.cycles) {
        setTimer({
          ...timer,
          phase: 'break',
          plannedPhaseSeconds: breakSec,
          remaining: breakSec,
          running: true
        })
        if (settings?.remindersEnabled) {
          void window.api.notify('休息护眼提醒', '已完成一个专注周期，起身活动、远眺 20 秒吧。')
        }
      } else {
        finishSession(timer, true)
      }
    } else if (timer.cycle < timer.cycles) {
      setTimer({
        ...timer,
        phase: 'focus',
        cycle: timer.cycle + 1,
        plannedPhaseSeconds: focusSec,
        remaining: focusSec,
        running: true
      })
    } else {
      finishSession(timer, true)
    }
  }, [timer?.remaining])

  // 锁机遮罩倒计时同步与异常解除
  useEffect(() => {
    if (timer && lockVisibleRef.current) {
      void window.api.lockUpdate(formatClock(timer.remaining))
    }
  }, [timer?.remaining])

  useEffect(() => {
    if (
      lockVisibleRef.current &&
      (!timer || timer.phase !== 'focus' || !timer.running || !timer.deepFocus)
    ) {
      lockVisibleRef.current = false
      void window.api.lockHide()
    }
  }, [timer?.phase, timer?.running, timer?.deepFocus, timer?.sessionId])

  // 前台窗口监听：分心应用触发锁机遮罩与中断记录
  useEffect(() => {
    const api = window.api
    const offFg = api.onForeground((fg) => {
      const current = stateRef.current
      const d = current.data
      const t = current.timer
      if (!d) return
      const cls = classifyForeground(fg.appName, fg.title, d.rules, t?.whitelist ?? d.settings.whitelist)
      const active = Boolean(t && t.phase === 'focus' && t.running && t.deepFocus)
      if (active && t && cls.category === 'distracting') {
        const now = Date.now()
        if (!lockVisibleRef.current) {
          lockVisibleRef.current = true
          void api.lockShow(formatClock(t.remaining))
        }
        const last = lastInterruptRef.current
        if (!last || last.app !== fg.appName || now - last.at > 30000) {
          lastInterruptRef.current = { app: fg.appName, at: now }
          setTimer((prev) =>
            prev && prev.sessionId === t.sessionId ? { ...prev, interruptions: prev.interruptions + 1 } : prev
          )
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  interruptions: [
                    ...prev.interruptions,
                    {
                      id: uid('int'),
                      sessionId: t.sessionId,
                      at: now,
                      appName: fg.appName,
                      reason: `分心应用：${cls.reason}`
                    }
                  ]
                }
              : prev
          )
          showToast(`检测到分心应用 ${fg.appName}，已锁机拦截并记录`)
        }
      } else if (lockVisibleRef.current) {
        lockVisibleRef.current = false
        void api.lockHide()
      }
    })

    const offEmergency = api.onLockEmergency(() => {
      lockVisibleRef.current = false
      void api.lockHide()
      const t = stateRef.current.timer
      showToast('已通过紧急通道退出深度专注锁机')
      if (t) {
        setTimer((prev) => (prev ? { ...prev, deepFocus: false } : prev))
        setData((prev) =>
          prev
            ? {
                ...prev,
                interruptions: [
                  ...prev.interruptions,
                  {
                    id: uid('int'),
                    sessionId: t.sessionId,
                    at: Date.now(),
                    appName: '锁机遮罩',
                    reason: '紧急退出锁机'
                  }
                ]
              }
            : prev
        )
      }
    })
    return () => {
      offFg()
      offEmergency()
    }
  }, [])

  // 每日计划开始提醒
  useEffect(() => {
    const check = (): void => {
      const d = stateRef.current.data
      if (!d || !d.settings.remindersEnabled) return
      const now = new Date()
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      if (hhmm < d.settings.startReminderTime) return
      const key = todayKey()
      if (notifiedReminderRef.current === key) return
      const pending = d.plans.filter((p) => p.status !== 'done' && p.dueDate <= key)
      if (pending.length > 0) {
        notifiedReminderRef.current = key
        void window.api.notify('今日学习计划提醒', `还有 ${pending.length} 项计划待完成，建议现在开始一段专注。`)
      }
    }
    check()
    const id = window.setInterval(check, 30000)
    return () => window.clearInterval(id)
  }, [])

  function startFocus(cardId?: string): void {
    const d = stateRef.current.data
    if (!d) return
    const now = Date.now()
    const cooldown = Math.max(0, d.settings.cooldownUntil - now)
    if (cooldown > 0 && d.settings.deepFocus) {
      showToast(`冷却期内不可开启深度专注，还需等待 ${formatClock(Math.ceil(cooldown / 1000))}`)
      return
    }
    const focusSec = Math.max(5, d.settings.focusMinutes) * 60
    const cycles = Math.max(1, d.settings.cycles)
    setView('focus')
    setTimer({
      sessionId: uid('ses'),
      cardId,
      phase: 'focus',
      cycle: 1,
      cycles,
      plannedPhaseSeconds: focusSec,
      remaining: focusSec,
      running: true,
      deepFocus: d.settings.deepFocus,
      focusAccumSeconds: 0,
      totalPlannedFocusSeconds: focusSec * cycles,
      startedAt: now,
      interruptions: 0,
      whitelist: [...d.settings.whitelist]
    })
    if (cardId) {
      mutate((prev) => ({
        ...prev,
        plans: prev.plans.map((p) =>
          p.id === cardId && p.status === 'todo' ? { ...p, status: 'doing', updatedAt: now } : p
        )
      }))
    }
    showToast(d.settings.deepFocus ? '已开始深度专注会话' : '专注会话已开始')
  }

  const togglePause = (): void => {
    const t = stateRef.current.timer
    if (!t || t.remaining <= 0) return
    setTimer({ ...t, running: !t.running })
    if (t.running) {
      lockVisibleRef.current = false
      void window.api.lockHide()
    }
  }

  const endEarly = (reason: string): void => {
    const t = stateRef.current.timer
    if (!t) return
    finishSession(t, false, reason)
  }

  if (!data) {
    return (
      <div className="boot-screen">
        <div className="brand-logo">TODO</div>
        <p>正在加载本地学习数据…</p>
      </div>
    )
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo">TODO</div>
          <div>
            <strong>智能学习分析</strong>
            <span>本地优先 · 专注工作台</span>
          </div>
        </div>

        <nav className="nav">
          {NAV.map((item) => (
            <button
              key={item.key}
              type="button"
              className={view === item.key ? 'nav-item nav-active' : 'nav-item'}
              onClick={() => setView(item.key)}
            >
              <span className="nav-code">{item.code}</span>
              <span className="nav-text">
                <strong>{item.label}</strong>
                <small>{item.desc}</small>
              </span>
              {item.key === 'focus' && timer && <span className="nav-live" />}
            </button>
          ))}
        </nav>

        <div className="sidebar-foot">
          {timer && (
            <button className="mini-timer" type="button" onClick={() => setView('focus')}>
              <span className={timer.phase === 'focus' ? 'mini-dot' : 'mini-dot mini-dot-break'} />
              <span>
                {timer.phase === 'focus' ? '专注中' : '休息中'} {formatClock(timer.remaining)}
              </span>
            </button>
          )}
          <span>v{info?.appVersion ?? '0.2.0'} · 数据仅存本机</span>
        </div>
      </aside>

      <main className="main">
        <div className="content">
          {view === 'plans' && (
            <PlansView data={data} onMutate={mutate} onStartFocus={startFocus} onToast={showToast} />
          )}
          {view === 'focus' && (
            <FocusView
              data={data}
              timer={timer}
              onMutate={mutate}
              onStart={startFocus}
              onTogglePause={togglePause}
              onEndEarly={endEarly}
              onToast={showToast}
            />
          )}
          {view === 'ai' && (
            <AiView data={data} hasAiKey={hasAiKey} onKeyChange={setHasAiKey} onMutate={mutate} onToast={showToast} />
          )}
          {view === 'analytics' && <AnalyticsView data={data} onToast={showToast} />}
          {view === 'settings' && (
            <SettingsView
              data={data}
              hasAiKey={hasAiKey}
              onMutate={mutate}
              onReplaceData={(d) => {
                setData(mergeLoaded(d, hasAiKey))
                setTimer(null)
                lockVisibleRef.current = false
                void window.api.lockHide()
              }}
              onToast={showToast}
            />
          )}
        </div>
      </main>

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
