import { useState } from 'react'
import type { AppData, AppSettings, CategoryRule, CategoryType } from '../../../shared/types'
import { uid } from '../../../shared/domain'

interface Props {
  data: AppData
  hasAiKey: boolean
  onMutate: (fn: (d: AppData) => AppData) => void
  onReplaceData: (data: AppData) => void
  onToast: (msg: string) => void
}

const CATEGORY_LABEL: Record<CategoryType, string> = {
  productive: '学习/工作（放行）',
  distracting: '分心（拦截）',
  neutral: '中性'
}

export default function SettingsView({
  data,
  hasAiKey,
  onMutate,
  onReplaceData,
  onToast
}: Props): JSX.Element {
  const s = data.settings
  const [newWhitelist, setNewWhitelist] = useState('')
  const [rulePattern, setRulePattern] = useState('')
  const [ruleTarget, setRuleTarget] = useState<'app' | 'title'>('app')
  const [ruleCategory, setRuleCategory] = useState<CategoryType>('productive')
  const [ruleNote, setRuleNote] = useState('')
  const [busy, setBusy] = useState(false)

  const update = (patch: Partial<AppSettings>): void => {
    onMutate((d) => ({ ...d, settings: { ...d.settings, ...patch } }))
  }

  const addWhitelist = (): void => {
    const name = newWhitelist.trim().toLowerCase().replace(/\.exe$/i, '')
    if (!name) return
    if (s.whitelist.some((w) => w.toLowerCase() === name)) {
      onToast('该应用已在白名单中')
      return
    }
    update({ whitelist: [...s.whitelist, name] })
    setNewWhitelist('')
  }

  const addRule = (): void => {
    const pattern = rulePattern.trim()
    if (!pattern) return
    const rule: CategoryRule = {
      id: uid('rule'),
      pattern,
      target: ruleTarget,
      category: ruleCategory,
      note: ruleNote.trim()
    }
    onMutate((d) => ({ ...d, rules: [...d.rules, rule] }))
    setRulePattern('')
    setRuleNote('')
    onToast('分类规则已添加，立即生效')
  }

  const removeRule = (id: string): void => {
    onMutate((d) => ({ ...d, rules: d.rules.filter((r) => r.id !== id) }))
  }

  const exportBackup = async (): Promise<void> => {
    setBusy(true)
    const res = await window.api.exportBackup(data)
    setBusy(false)
    if (res.ok) onToast('备份已导出')
    else if (!res.canceled) onToast(`导出失败：${res.error ?? '未知错误'}`)
  }

  const importBackup = async (): Promise<void> => {
    if (!window.confirm('导入备份将覆盖当前全部计划、会话记录与设置，确认继续？')) return
    setBusy(true)
    const res = await window.api.importBackup()
    setBusy(false)
    if (!res.ok) {
      if (!res.canceled) onToast(`导入失败：${res.error ?? '未知错误'}`)
      return
    }
    if (res.data && window.confirm('已读取备份文件，确认用其覆盖当前数据？')) {
      onReplaceData(res.data)
      onToast('备份已恢复')
    }
  }

  return (
    <div className="view">
      <div className="view-head">
        <div>
          <h2>数据与设置</h2>
          <p className="view-sub">本地持久化、备份恢复、白名单、分类规则与提醒设置。</p>
        </div>
      </div>

      <div className="settings-grid">
        <section className="panel">
          <div className="panel-title">提醒通知（M5）</div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={s.remindersEnabled}
              onChange={(e) => update({ remindersEnabled: e.target.checked })}
            />
            <span>开启计划提醒与休息护眼提醒</span>
          </label>
          <div className="form-grid">
            <label className="field">
              <span>每日计划提醒时间</span>
              <input
                className="input"
                type="time"
                value={s.startReminderTime}
                onChange={(e) => update({ startReminderTime: e.target.value || '09:00' })}
              />
            </label>
            <label className="field">
              <span>休息提醒间隔（分钟）</span>
              <input
                className="input"
                type="number"
                min={15}
                max={120}
                value={s.breakReminderMinutes}
                onChange={(e) =>
                  update({ breakReminderMinutes: Math.min(120, Math.max(15, Number(e.target.value) || 30)) })
                }
              />
            </label>
          </div>
          <div className="inline-actions">
            <button
              className="btn btn-small"
              type="button"
              onClick={() => void window.api.notify('TODO 智能学习分析系统', '通知测试成功：记得按时开始今天的学习计划。')}
            >
              发送测试通知
            </button>
            <span className="field-hint">专注阶段结束进入休息时会自动发送护眼提醒。</span>
          </div>
        </section>

        <section className="panel">
          <div className="panel-title">专注冷却与白名单（M2）</div>
          <div className="form-grid">
            <label className="field">
              <span>中断冷却期（1–10 分钟）</span>
              <input
                className="input"
                type="number"
                min={1}
                max={10}
                value={s.cooldownMinutes}
                onChange={(e) =>
                  update({ cooldownMinutes: Math.min(10, Math.max(1, Number(e.target.value) || 3)) })
                }
              />
            </label>
          </div>
          <div className="field">
            <span>应用白名单（会话期间不受锁机拦截）</span>
            <div className="subtask-editor">
              <input
                className="input"
                placeholder="输入进程名，例如 code / chrome / winword"
                value={newWhitelist}
                onChange={(e) => setNewWhitelist(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addWhitelist()
                  }
                }}
              />
              <button className="btn btn-small" type="button" onClick={addWhitelist}>
                添加
              </button>
            </div>
            <div className="chip-list">
              {s.whitelist.length === 0 ? (
                <span className="field-hint">当前没有白名单应用；白名单变更在下次会话开始时生效。</span>
              ) : (
                s.whitelist.map((w) => (
                  <span key={w} className="chip">
                    {w}
                    <button
                      className="chip-x"
                      type="button"
                      onClick={() => update({ whitelist: s.whitelist.filter((x) => x !== w) })}
                    >
                      ×
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>
        </section>

        <section className="panel settings-wide">
          <div className="panel-title">应用分类规则（M6）</div>
          <p className="field-hint">
            内置规则覆盖常见学习/工作与娱乐应用，并支持浏览器标题关键词判断。自定义规则优先级更高：按应用进程名或窗口标题关键词匹配，可随时增删；修改后新会话即时生效。
          </p>
          <div className="rule-form">
            <input
              className="input"
              placeholder="进程名或标题关键词，如 steam / 抖音 / github"
              value={rulePattern}
              onChange={(e) => setRulePattern(e.target.value)}
            />
            <select
              className="input input-small"
              value={ruleTarget}
              onChange={(e) => setRuleTarget(e.target.value as 'app' | 'title')}
            >
              <option value="app">按应用进程名</option>
              <option value="title">按窗口标题</option>
            </select>
            <select
              className="input"
              value={ruleCategory}
              onChange={(e) => setRuleCategory(e.target.value as CategoryType)}
            >
              {(Object.keys(CATEGORY_LABEL) as CategoryType[]).map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
              ))}
            </select>
            <input
              className="input"
              placeholder="备注（可选）"
              value={ruleNote}
              onChange={(e) => setRuleNote(e.target.value)}
            />
            <button className="btn btn-primary btn-small" type="button" onClick={addRule}>
              添加规则
            </button>
          </div>
          {data.rules.length === 0 ? (
            <div className="empty-mini">尚未添加自定义规则。</div>
          ) : (
            <div className="rule-list">
              {data.rules.map((r) => (
                <div key={r.id} className="rule-row">
                  <span className={`tag tag-cat-${r.category}`}>{CATEGORY_LABEL[r.category]}</span>
                  <span className="rule-pattern">
                    {r.target === 'app' ? '进程名' : '窗口标题'} 包含 “{r.pattern}”
                  </span>
                  {r.note && <span className="rule-note">{r.note}</span>}
                  <button className="link-btn" type="button" onClick={() => removeRule(r.id)}>
                    删除
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-title">本地存储与备份（M6）</div>
          <label className="field">
            <span>数据保留天数</span>
            <input
              className="input"
              type="number"
              min={30}
              max={3650}
              value={s.dataRetentionDays}
              onChange={(e) =>
                update({ dataRetentionDays: Math.min(3650, Math.max(30, Number(e.target.value) || 365)) })
              }
            />
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={s.autoStart}
              onChange={(e) => {
                update({ autoStart: e.target.checked })
                void window.api.setAutoStart(e.target.checked)
              }}
            />
            <span>开机自动启动</span>
          </label>
          <div className="inline-actions">
            <button className="btn btn-small" type="button" disabled={busy} onClick={() => void exportBackup()}>
              导出备份（JSON）
            </button>
            <button className="btn btn-small" type="button" disabled={busy} onClick={() => void importBackup()}>
              导入并恢复备份
            </button>
          </div>
          <p className="field-hint">
            数据保存在本机，每日自动留存一份备份并保留最近 7 份；导出备份不包含 AI 密钥明文。
          </p>
        </section>

        <section className="panel">
          <div className="panel-title">安全与隐私</div>
          <div className="info-row">
            <span>AI API 密钥</span>
            <strong>{hasAiKey ? '已通过系统安全存储加密' : '未配置'}</strong>
          </div>
          <div className="info-row">
            <span>数据存储位置</span>
            <strong>本机用户数据目录</strong>
          </div>
          <div className="info-row">
            <span>行为采集范围</span>
            <strong>仅时长 / 中断 / 科目</strong>
          </div>
          <p className="field-hint">
            系统不采集键盘输入、剪贴板、完整窗口标题与页面内容；AI 请求仅发送用户主动输入的内容与统计汇总。
          </p>
        </section>
      </div>
    </div>
  )
}
