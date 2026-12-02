import { useEffect, useState } from 'react'
import type { AppInfo, ModuleSummary } from '../../shared/types'

const modules: ModuleSummary[] = [
  { id: 'M1', name: '学习计划管理', desc: '计划卡片 · 状态流转 · 今日与本周视图', sprint: 'Sprint 1' },
  { id: 'M2', name: '专注与锁机', desc: '专注会话 · 深度专注拦截 · 中断冷却', sprint: 'Sprint 2' },
  { id: 'M3', name: 'AI 学习助手', desc: '对话答疑 · 计划生成 · 复盘建议', sprint: 'Sprint 2' },
  { id: 'M4', name: '学习分析', desc: '行为采集 · 专注指数 · 日周月看板', sprint: 'Sprint 3' },
  { id: 'M5', name: '提醒通知', desc: '计划提醒 · 开始提醒 · 休息护眼', sprint: 'Sprint 3' },
  { id: 'M6', name: '数据与设置', desc: '本地存储 · 备份恢复 · 系统设置', sprint: 'Sprint 3' }
]

export default function App(): JSX.Element {
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [active, setActive] = useState<string>('M1')

  useEffect(() => {
    const api = window.api
    if (!api) return
    api
      .info()
      .then(setInfo)
      .catch(() => setInfo(null))
  }, [])

  const current = modules.find((m) => m.id === active) ?? modules[0]

  return (
    <div className="app">
      <header className="hero">
        <div className="hero-badge">工程骨架 · v0.1.0</div>
        <h1>TODO 智能学习分析系统</h1>
        <p className="hero-sub">
          把学习计划做成可执行的卡片，用专注锁机管住分心，用 AI 与数据分析让每一段学习时间有计划、有约束、有反馈。
        </p>
        <div className="hero-actions">
          <button className="btn btn-primary" type="button" disabled>
            开始专注（待实现）
          </button>
          <button className="btn" type="button" disabled>
            新建计划卡片（待实现）
          </button>
        </div>
      </header>

      <section className="grid">
        {modules.map((m) => (
          <button
            key={m.id}
            type="button"
            className={m.id === active ? 'card card-active' : 'card'}
            onClick={() => setActive(m.id)}
          >
            <div className="card-head">
              <span className="card-id">{m.id}</span>
              <span className="card-sprint">{m.sprint}</span>
            </div>
            <h3>{m.name}</h3>
            <p>{m.desc}</p>
          </button>
        ))}
      </section>

      <section className="panel">
        <div className="panel-label">当前选中模块</div>
        <div className="panel-body">
          <strong>
            {current.id} {current.name}
          </strong>
          <span>{current.desc}</span>
        </div>
        <div className="panel-hint">骨架阶段仅完成工程初始化，业务功能按迭代计划实现。</div>
      </section>

      <footer className="footer">
        {info ? (
          <>
            <span>Electron {info.electron}</span>
            <span>Chromium {info.chrome}</span>
            <span>Node {info.node}</span>
            <span>
              {info.platform} / {info.arch}
            </span>
          </>
        ) : (
          <span>运行环境信息加载中…</span>
        )}
      </footer>
    </div>
  )
}
