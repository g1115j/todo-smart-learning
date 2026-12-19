import { useMemo, useState } from 'react'
import type { AppData, PlanCard, PlanStatus, Priority, RepeatRule, SubTask } from '../../../shared/types'
import { todayKey, uid } from '../../../shared/domain'

interface Props {
  data: AppData
  onMutate: (fn: (d: AppData) => AppData) => void
  onStartFocus: (cardId: string) => void
  onToast: (msg: string) => void
}

type ViewTab = 'kanban' | 'list' | 'today' | 'week'

const COLUMNS: { key: PlanStatus; label: string }[] = [
  { key: 'todo', label: '待开始' },
  { key: 'doing', label: '进行中' },
  { key: 'done', label: '已完成' }
]

const PRIORITY_LABEL: Record<Priority, string> = { high: '高', medium: '中', low: '低' }
const STATUS_LABEL: Record<PlanStatus, string> = { todo: '待开始', doing: '进行中', done: '已完成' }

function weekEndKey(): string {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  const dow = d.getDay() === 0 ? 7 : d.getDay()
  d.setDate(d.getDate() + (7 - dow))
  return todayKey(d.getTime())
}

interface FormState {
  id?: string
  title: string
  subject: string
  targetMinutes: string
  dueDate: string
  priority: Priority
  notes: string
  subtasks: SubTask[]
  repeat: RepeatRule
  createdAt?: number
  status?: PlanStatus
}

function emptyForm(): FormState {
  return {
    title: '',
    subject: '',
    targetMinutes: '60',
    dueDate: todayKey(),
    priority: 'medium',
    notes: '',
    subtasks: [],
    repeat: 'none'
  }
}

export default function PlansView({ data, onMutate, onStartFocus, onToast }: Props): JSX.Element {
  const [tab, setTab] = useState<ViewTab>('kanban')
  const [subjectFilter, setSubjectFilter] = useState('all')
  const [priorityFilter, setPriorityFilter] = useState<'all' | Priority>('all')
  const [form, setForm] = useState<FormState | null>(null)
  const [newSubtask, setNewSubtask] = useState('')
  const [formError, setFormError] = useState('')
  const [dragId, setDragId] = useState<string | null>(null)

  const today = todayKey()
  const endOfWeek = weekEndKey()

  const subjects = useMemo(
    () => [...new Set(data.plans.map((p) => p.subject).filter(Boolean))],
    [data.plans]
  )

  const progressOf = (card: PlanCard): number => {
    const focused = data.sessions
      .filter((s) => s.cardId === card.id)
      .reduce((sum, s) => sum + s.focusSeconds, 0)
    const target = Math.max(1, card.targetMinutes * 60)
    return Math.min(100, Math.round((focused / target) * 100))
  }

  const matchFilters = (card: PlanCard): boolean => {
    if (subjectFilter !== 'all' && card.subject !== subjectFilter) return false
    if (priorityFilter !== 'all' && card.priority !== priorityFilter) return false
    const isTemplate = (card.repeat ?? 'none') !== 'none'
    if (tab === 'today') return card.dueDate <= today && card.status !== 'done' && !isTemplate
    if (tab === 'week') return card.dueDate >= today && card.dueDate <= endOfWeek && card.status !== 'done' && !isTemplate
    return true
  }

  const visiblePlans = data.plans
    .filter(matchFilters)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || b.createdAt - a.createdAt)

  const openCreate = (): void => {
    setForm(emptyForm())
    setNewSubtask('')
    setFormError('')
  }

  const openEdit = (card: PlanCard): void => {
    setForm({
      id: card.id,
      title: card.title,
      subject: card.subject,
      targetMinutes: String(card.targetMinutes),
      dueDate: card.dueDate,
      priority: card.priority,
      notes: card.notes,
      subtasks: card.subtasks.map((t) => ({ ...t })),
      repeat: card.repeat ?? 'none',
      createdAt: card.createdAt,
      status: card.status
    })
    setNewSubtask('')
    setFormError('')
  }

  const saveForm = (): void => {
    if (!form) return
    const title = form.title.trim()
    if (!title) {
      setFormError('标题不能为空')
      return
    }
    const minutes = Number(form.targetMinutes)
    if (!Number.isFinite(minutes) || minutes < 15 || minutes > 720) {
      setFormError('目标时长需在 15 分钟至 12 小时（720 分钟）之间')
      return
    }
    const now = Date.now()
    const card: PlanCard = {
      id: form.id ?? uid('plan'),
      title,
      subject: form.subject.trim() || '通用',
      targetMinutes: Math.round(minutes),
      dueDate: form.dueDate || todayKey(),
      priority: form.priority,
      notes: form.notes.trim(),
      status: form.status ?? 'todo',
      subtasks: form.subtasks.slice(0, 20),
      repeat: form.repeat,
      createdAt: form.createdAt ?? now,
      updatedAt: now
    }
    onMutate((d) => {
      const exists = d.plans.some((p) => p.id === card.id)
      return {
        ...d,
        plans: exists
          ? d.plans.map((p) =>
              p.id === card.id ? { ...card, templateId: p.templateId, instanceKey: p.instanceKey } : p
            )
          : [card, ...d.plans]
      }
    })
    setForm(null)
    onToast(form.id ? '计划卡片已更新' : card.repeat !== 'none' ? '计划卡片已创建并设为周期重复' : '计划卡片已创建')
  }

  const stopRepeat = (card: PlanCard): void => {
    onMutate((d) => ({
      ...d,
      plans: d.plans.map((p) => (p.id === card.id ? { ...p, repeat: 'none', updatedAt: Date.now() } : p))
    }))
    onToast(`已关闭“${card.title}”的周期重复，历史实例保留`)
  }

  const removeCard = (card: PlanCard): void => {
    const subNote = card.subtasks.length ? `，其下 ${card.subtasks.length} 个子任务将一并删除` : ''
    if (!window.confirm(`确认删除“${card.title}”${subNote}？`)) return
    onMutate((d) => ({ ...d, plans: d.plans.filter((p) => p.id !== card.id) }))
    onToast('计划卡片已删除')
  }

  const moveCard = (id: string, status: PlanStatus): void => {
    onMutate((d) => ({
      ...d,
      plans: d.plans.map((p) => (p.id === id ? { ...p, status, updatedAt: Date.now() } : p))
    }))
  }

  const toggleSubtask = (cardId: string, subId: string): void => {
    onMutate((d) => ({
      ...d,
      plans: d.plans.map((p) =>
        p.id === cardId
          ? {
              ...p,
              updatedAt: Date.now(),
              subtasks: p.subtasks.map((t) => (t.id === subId ? { ...t, done: !t.done } : t))
            }
          : p
      )
    }))
  }

  const addSubtask = (): void => {
    if (!form) return
    const title = newSubtask.trim()
    if (!title) return
    if (form.subtasks.length >= 20) {
      setFormError('每个计划卡片最多 20 个子任务')
      return
    }
    setForm({ ...form, subtasks: [...form.subtasks, { id: uid('sub'), title, done: false }] })
    setNewSubtask('')
    setFormError('')
  }

  const renderCard = (card: PlanCard, draggable: boolean): JSX.Element => {
    const progress = progressOf(card)
    const doneSubs = card.subtasks.filter((t) => t.done).length
    const overdue = card.status !== 'done' && card.dueDate < today
    return (
      <div
        key={card.id}
        className={draggable ? 'plan-card' : 'plan-card plan-card-static'}
        draggable={draggable}
        onDragStart={() => setDragId(card.id)}
        onDragEnd={() => setDragId(null)}
      >
        <div className="plan-card-top">
          <span className={`tag tag-priority-${card.priority}`}>优先级 {PRIORITY_LABEL[card.priority]}</span>
          <span className={overdue ? 'plan-due plan-due-overdue' : 'plan-due'}>
            {overdue ? '已逾期 ' : '截止 '}
            {card.dueDate}
          </span>
        </div>
        <h4>{card.title}</h4>
        <div className="plan-meta">
          <span className="tag tag-subject">{card.subject || '通用'}</span>
          <span className="plan-target">目标 {card.targetMinutes} 分钟</span>
          {card.status === 'done' && <span className="tag tag-done">已完成</span>}
          {card.repeat === 'daily' && <span className="tag tag-repeat">每日重复模板</span>}
          {card.repeat === 'weekly' && <span className="tag tag-repeat">每周重复模板</span>}
          {card.templateId && <span className="tag tag-instance">重复实例</span>}
        </div>
        {card.notes && <p className="plan-notes">{card.notes}</p>}
        <div className="progress">
          <div className="progress-bar" style={{ width: `${progress}%` }} />
        </div>
        <div className="progress-label">
          累计专注 {progress}% {doneSubs > 0 && `· 子任务 ${doneSubs}/${card.subtasks.length}`}
        </div>
        {card.subtasks.length > 0 && (
          <div className="subtask-list">
            {card.subtasks.map((t) => (
              <label key={t.id} className="subtask-item">
                <input
                  type="checkbox"
                  checked={t.done}
                  onChange={() => toggleSubtask(card.id, t.id)}
                />
                <span className={t.done ? 'subtask-done' : ''}>{t.title}</span>
              </label>
            ))}
          </div>
        )}
        <div className="plan-actions">
          <button className="btn btn-small btn-primary" type="button" onClick={() => onStartFocus(card.id)}>
            开始专注
          </button>
          <button className="btn btn-small" type="button" onClick={() => openEdit(card)}>
            编辑
          </button>
          {(card.repeat === 'daily' || card.repeat === 'weekly') && (
            <button className="btn btn-small" type="button" onClick={() => stopRepeat(card)}>
              关闭重复
            </button>
          )}
          <button className="btn btn-small btn-danger" type="button" onClick={() => removeCard(card)}>
            删除
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="view">
      <div className="view-head">
        <div>
          <h2>学习计划管理</h2>
          <p className="view-sub">计划卡片即专注入口：创建目标、拆解子任务、追踪进度并一键进入专注会话。</p>
        </div>
        <button className="btn btn-primary" type="button" onClick={openCreate}>
          + 新建计划卡片
        </button>
      </div>

      <div className="toolbar">
        <div className="tabs">
          {(
            [
              ['kanban', '看板'],
              ['list', '列表'],
              ['today', '今日待办'],
              ['week', '本周计划']
            ] as [ViewTab, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={tab === key ? 'tab tab-active' : 'tab'}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="toolbar-filters">
          <select
            className="input input-small"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="按科目筛选"
          >
            <option value="all">全部科目</option>
            {subjects.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            className="input input-small"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | Priority)}
            aria-label="按优先级筛选"
          >
            <option value="all">全部优先级</option>
            <option value="high">高优先级</option>
            <option value="medium">中优先级</option>
            <option value="low">低优先级</option>
          </select>
        </div>
      </div>

      {(tab === 'kanban' || tab === 'list') && data.plans.length === 0 ? (
        <div className="empty-state">
          <strong>还没有计划卡片</strong>
          <span>点击右上角“新建计划卡片”，把今天要学的内容变成一个可执行的目标。</span>
        </div>
      ) : tab === 'kanban' ? (
        <div className="kanban">
          {COLUMNS.map((col) => {
            const list = visiblePlans.filter((p) => p.status === col.key)
            return (
              <div
                key={col.key}
                className="kanban-col"
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragId) {
                    moveCard(dragId, col.key)
                    setDragId(null)
                  }
                }}
              >
                <div className="kanban-head">
                  <span>{col.label}</span>
                  <span className="kanban-count">{list.length}</span>
                </div>
                <div className="kanban-body">
                  {list.length === 0 ? (
                    <div className="kanban-empty">拖拽卡片到此列</div>
                  ) : (
                    list.map((card) => renderCard(card, true))
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="plan-list">
          {visiblePlans.length === 0 ? (
            <div className="empty-state">
              <strong>{tab === 'today' ? '今日暂无待办计划' : tab === 'week' ? '本周暂无待办计划' : '没有符合条件的计划'}</strong>
              <span>
                {tab === 'today' || tab === 'week'
                  ? '可以新建一张卡片，或调整截止日期与筛选条件。'
                  : '调整科目或优先级筛选后再试。'}
              </span>
            </div>
          ) : (
            visiblePlans.map((card) => (
              <div key={card.id} className="plan-list-row">
                <div className="plan-list-main">{renderCard(card, false)}</div>
                <div className="plan-list-side">
                  <label className="field-label">状态</label>
                  <select
                    className="input input-small"
                    value={card.status}
                    onChange={(e) => moveCard(card.id, e.target.value as PlanStatus)}
                  >
                    {(Object.keys(STATUS_LABEL) as PlanStatus[]).map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {form && (
        <div className="modal-mask" onMouseDown={() => setForm(null)}>
          <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>{form.id ? '编辑计划卡片' : '新建计划卡片'}</h3>
              <button className="icon-btn" type="button" onClick={() => setForm(null)}>
                ×
              </button>
            </div>
            <div className="modal-body">
              <label className="field">
                <span>标题（必填）</span>
                <input
                  className="input"
                  value={form.title}
                  autoFocus
                  maxLength={80}
                  placeholder="例如：复习高数第三章极限"
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </label>
              <div className="form-grid">
                <label className="field">
                  <span>科目</span>
                  <input
                    className="input"
                    value={form.subject}
                    placeholder="例如：高等数学"
                    onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span>目标时长（分钟，15–720）</span>
                  <input
                    className="input"
                    type="number"
                    min={15}
                    max={720}
                    value={form.targetMinutes}
                    onChange={(e) => setForm({ ...form, targetMinutes: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span>截止日期</span>
                  <input
                    className="input"
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span>优先级</span>
                  <select
                    className="input"
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value as Priority })}
                  >
                    <option value="high">高</option>
                    <option value="medium">中</option>
                    <option value="low">低</option>
                  </select>
                </label>
              </div>
              <div className="form-grid">
                <label className="field">
                  <span>周期重复</span>
                  <select
                    className="input"
                    value={form.repeat}
                    onChange={(e) => setForm({ ...form, repeat: e.target.value as RepeatRule })}
                  >
                    <option value="none">不重复</option>
                    <option value="daily">每日重复（自动生成当日实例）</option>
                    <option value="weekly">每周重复（自动生成本周实例）</option>
                  </select>
                </label>
              </div>
              {form.repeat !== 'none' && (
                <p className="field-hint">
                  该卡片将作为重复模板，每日/每周自动生成一张待办实例（已生成的历史实例不受影响），可随时点击“关闭重复”停止生成。
                </p>
              )}
              <label className="field">
                <span>备注</span>
                <textarea
                  className="input textarea"
                  rows={3}
                  value={form.notes}
                  placeholder="补充学习要求、资料位置等"
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </label>
              <div className="field">
                <span>子任务（最多 20 个）</span>
                <div className="subtask-editor">
                  <input
                    className="input"
                    value={newSubtask}
                    placeholder="输入子任务后点击添加"
                    onChange={(e) => setNewSubtask(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        addSubtask()
                      }
                    }}
                  />
                  <button className="btn btn-small" type="button" onClick={addSubtask}>
                    添加
                  </button>
                </div>
                {form.subtasks.length > 0 && (
                  <div className="subtask-list">
                    {form.subtasks.map((t) => (
                      <div key={t.id} className="subtask-edit-row">
                        <label className="subtask-item">
                          <input
                            type="checkbox"
                            checked={t.done}
                            onChange={() =>
                              setForm({
                                ...form,
                                subtasks: form.subtasks.map((x) =>
                                  x.id === t.id ? { ...x, done: !x.done } : x
                                )
                              })
                            }
                          />
                          <span className={t.done ? 'subtask-done' : ''}>{t.title}</span>
                        </label>
                        <button
                          className="link-btn"
                          type="button"
                          onClick={() =>
                            setForm({ ...form, subtasks: form.subtasks.filter((x) => x.id !== t.id) })
                          }
                        >
                          移除
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {formError && <div className="form-error">{formError}</div>}
            </div>
            <div className="modal-foot">
              <button className="btn" type="button" onClick={() => setForm(null)}>
                取消
              </button>
              <button className="btn btn-primary" type="button" onClick={saveForm}>
                保存
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
