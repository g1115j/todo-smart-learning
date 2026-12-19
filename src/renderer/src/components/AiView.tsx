import { useEffect, useMemo, useState } from 'react'
import type { AISettings, AppData, ChatMessage, PlanDraft, RangeKey } from '../../../shared/types'
import {
  buildReviewSummary,
  computeStats,
  draftToCard,
  parsePlanDrafts,
  todayKey,
  uid
} from '../../../shared/domain'

interface Props {
  data: AppData
  hasAiKey: boolean
  onKeyChange: (has: boolean) => void
  onMutate: (fn: (d: AppData) => AppData) => void
  onToast: (msg: string) => void
}

interface ConfigForm {
  baseUrl: string
  model: string
  temperature: string
  timeoutMs: string
}

export default function AiView({ data, hasAiKey, onKeyChange, onMutate, onToast }: Props): JSX.Element {
  const [tab, setTab] = useState<'chat' | 'plan' | 'review'>('chat')
  const [config, setConfig] = useState<ConfigForm>({
    baseUrl: data.settings.ai.baseUrl,
    model: data.settings.ai.model,
    temperature: String(data.settings.ai.temperature),
    timeoutMs: String(data.settings.ai.timeoutMs)
  })
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [configMsg, setConfigMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setConfig({
      baseUrl: data.settings.ai.baseUrl,
      model: data.settings.ai.model,
      temperature: String(data.settings.ai.temperature),
      timeoutMs: String(data.settings.ai.timeoutMs)
    })
  }, [data.settings.ai.baseUrl, data.settings.ai.model, data.settings.ai.temperature, data.settings.ai.timeoutMs])

  const aiReqBase = (): { baseUrl: string; model: string; temperature: number; timeoutMs: number; apiKey?: string } => ({
    baseUrl: config.baseUrl.trim(),
    model: config.model.trim(),
    temperature: Number(config.temperature) || 0.7,
    timeoutMs: Number(config.timeoutMs) || 30000,
    apiKey: apiKeyInput.trim() || undefined
  })

  const saveConfig = async (): Promise<void> => {
    setConfigMsg('')
    if (!config.baseUrl.trim() || !config.model.trim()) {
      setConfigMsg('服务地址与模型名称不能为空')
      return
    }
    try {
      let keyOk = hasAiKey
      if (apiKeyInput.trim()) {
        await window.api.setAiKey(apiKeyInput.trim())
        keyOk = true
        setApiKeyInput('')
      }
      const ai: AISettings = {
        baseUrl: config.baseUrl.trim(),
        model: config.model.trim(),
        temperature: Math.min(2, Math.max(0, Number(config.temperature) || 0.7)),
        timeoutMs: Math.min(120000, Math.max(5000, Number(config.timeoutMs) || 30000)),
        apiKeyConfigured: keyOk
      }
      onMutate((d) => ({ ...d, settings: { ...d.settings, ai } }))
      onKeyChange(keyOk)
      onToast('模型配置已保存')
      setConfigMsg(keyOk ? '配置已保存，API 密钥已加密存储' : '配置已保存（尚未设置 API 密钥）')
    } catch (err) {
      setConfigMsg(err instanceof Error ? err.message : String(err))
    }
  }

  const clearKey = async (): Promise<void> => {
    await window.api.clearAiKey()
    onKeyChange(false)
    onMutate((d) => ({ ...d, settings: { ...d.settings, ai: { ...d.settings.ai, apiKeyConfigured: false } } }))
    setConfigMsg('API 密钥已清除')
  }

  const testConnection = async (): Promise<void> => {
    setError('')
    setConfigMsg('')
    if (!config.baseUrl.trim() || !config.model.trim()) {
      setConfigMsg('请先填写服务地址与模型名称')
      return
    }
    if (!hasAiKey && !apiKeyInput.trim()) {
      setConfigMsg('请先填写 API 密钥')
      return
    }
    setBusy(true)
    const res = await window.api.aiCall({
      ...aiReqBase(),
      messages: [{ role: 'user', content: '请只回复：OK' }],
      maxTokens: 16
    })
    setBusy(false)
    setConfigMsg(res.ok ? `连通性测试成功：${(res.text ?? '').slice(0, 60)}` : `连通性测试失败：${res.error}`)
  }

  // 对话答疑
  const [chatInput, setChatInput] = useState('')
  const [chatCardId, setChatCardId] = useState('')
  const [chatSending, setChatSending] = useState(false)
  const [streamText, setStreamText] = useState('')

  const sendChat = async (): Promise<void> => {
    const text = chatInput.trim()
    if (!text || chatSending) return
    setError('')
    if (!config.baseUrl.trim() || !config.model.trim() || (!hasAiKey && !apiKeyInput.trim())) {
      setError('请先在“模型服务配置”中填写服务地址、模型与 API 密钥并保存')
      return
    }
    const userMsg: ChatMessage = { id: uid('msg'), role: 'user', content: text, at: Date.now() }
    onMutate((d) => ({ ...d, chat: [...d.chat, userMsg] }))
    setChatInput('')
    setChatSending(true)
    setStreamText('')
    const card = chatCardId ? data.plans.find((p) => p.id === chatCardId) : undefined
    const system = [
      '你是“TODO 智能学习分析系统”内置的中文学习助手。回答务必简洁、可执行，使用简体中文。',
      '如果提供了学习计划卡片上下文，请结合该卡片的标题、科目、目标时长与截止日期给出建议。',
      card
        ? `当前关联计划卡片：标题「${card.title}」，科目「${card.subject}」，目标 ${card.targetMinutes} 分钟，截止 ${card.dueDate}，备注：${card.notes || '无'}。`
        : ''
    ]
      .filter(Boolean)
      .join('\n')
    const history = [...data.chat, userMsg].slice(-12).map((m) => ({ role: m.role, content: m.content }))
    const res = await window.api.aiStream(
      {
        ...aiReqBase(),
        messages: [{ role: 'system', content: system }, ...history],
        maxTokens: 1200
      },
      (delta) => setStreamText((prev) => prev + delta)
    )
    setChatSending(false)
    setStreamText('')
    if (!res.ok || !res.text) {
      setError(res.error || 'AI 请求失败')
      return
    }
    const reply: ChatMessage = { id: uid('msg'), role: 'assistant', content: res.text, at: Date.now() }
    onMutate((d) => ({ ...d, chat: [...d.chat, reply] }))
  }

  const clearChat = (): void => {
    if (!window.confirm('确认清空全部对话记录？')) return
    onMutate((d) => ({ ...d, chat: [] }))
  }

  // 计划生成
  const [goal, setGoal] = useState('')
  const [availableTime, setAvailableTime] = useState('每天 2 小时')
  const [deadline, setDeadline] = useState(todayKey(Date.now() + 7 * 86400000))
  const [drafts, setDrafts] = useState<PlanDraft[]>([])
  const [planRaw, setPlanRaw] = useState('')
  const [planBusy, setPlanBusy] = useState(false)

  const generatePlan = async (): Promise<void> => {
    setError('')
    setPlanRaw('')
    if (!goal.trim()) {
      setError('请填写学习目标')
      return
    }
    if (!config.baseUrl.trim() || !config.model.trim() || (!hasAiKey && !apiKeyInput.trim())) {
      setError('请先在“模型服务配置”中填写服务地址、模型与 API 密钥并保存')
      return
    }
    setPlanBusy(true)
    const prompt = [
      `请为以下学习目标生成可执行的学习计划卡片。今天是 ${todayKey()}。`,
      `学习目标：${goal.trim()}`,
      `可用时间：${availableTime.trim() || '未说明'}`,
      `截止日期：${deadline || todayKey(Date.now() + 7 * 86400000)}`,
      '只输出一个 JSON 数组，不要输出任何其他文字或 Markdown 代码块标记。',
      '数组元素字段：title(字符串，必填)、subject(字符串)、targetMinutes(15到720的整数)、dueDate(YYYY-MM-DD)、priority(high/medium/low)、notes(字符串)、subtasks(字符串数组，最多20个)。',
      '请把目标拆分为 3 到 8 张卡片，每张卡片给出 2 到 5 个子任务，日期安排合理且不超过截止日期。'
    ].join('\n')
    const res = await window.api.aiCall({
      ...aiReqBase(),
      messages: [
        { role: 'system', content: '你是学习计划设计助手，只输出严格合法的 JSON。' },
        { role: 'user', content: prompt }
      ],
      maxTokens: 2000
    })
    setPlanBusy(false)
    if (!res.ok || !res.text) {
      setError(res.error || 'AI 请求失败')
      return
    }
    setPlanRaw(res.text)
    const parsed = parsePlanDrafts(res.text)
    if (parsed.length === 0) {
      setError('AI 输出格式异常，无法解析为计划卡片，请重新生成')
      setDrafts([])
      return
    }
    setDrafts(parsed)
  }

  const importDrafts = (): void => {
    if (drafts.length === 0) return
    const cards = drafts.map(draftToCard)
    onMutate((d) => ({ ...d, plans: [...cards, ...d.plans] }))
    onToast(`已导入 ${cards.length} 张计划卡片`)
    setDrafts([])
    setGoal('')
  }

  // 复盘
  const [range, setRange] = useState<RangeKey>('week')
  const [reviewText, setReviewText] = useState('')
  const [reviewBusy, setReviewBusy] = useState(false)
  const rangeStats = useMemo(() => computeStats(data, range), [data, range])
  const rangeLabel = range === 'day' ? '今日' : range === 'week' ? '本周' : '本月'

  const generateReview = async (): Promise<void> => {
    setError('')
    setReviewText('')
    if (rangeStats.sessionCount === 0) {
      setError('当前周期没有专注记录，无法生成复盘')
      return
    }
    if (!config.baseUrl.trim() || !config.model.trim() || (!hasAiKey && !apiKeyInput.trim())) {
      setError('请先在“模型服务配置”中填写服务地址、模型与 API 密钥并保存')
      return
    }
    setReviewBusy(true)
    const summary = buildReviewSummary(data, range)
    const res = await window.api.aiCall({
      ...aiReqBase(),
      messages: [
        {
          role: 'system',
          content:
            '你是学习复盘教练。只能引用用户提供的真实统计数据，不得编造数据；请用简体中文输出三段：完成情况、中断归因、下一步改进建议（不超过 300 字）。'
        },
        { role: 'user', content: summary }
      ],
      maxTokens: 800
    })
    setReviewBusy(false)
    if (!res.ok || !res.text) {
      setError(res.error || 'AI 请求失败')
      return
    }
    setReviewText(res.text)
  }

  return (
    <div className="view">
      <div className="view-head">
        <div>
          <h2>AI 学习助手</h2>
          <p className="view-sub">支持 OpenAI 兼容接口（自定义 Base URL 与模型），API 密钥由系统安全加密存储于本机。</p>
        </div>
      </div>

      <section className="panel config-panel">
        <div className="panel-title">模型服务配置</div>
        <div className="form-grid form-grid-4">
          <label className="field">
            <span>Base URL</span>
            <input
              className="input"
              placeholder="例如 https://api.example.com/v1"
              value={config.baseUrl}
              onChange={(e) => setConfig({ ...config, baseUrl: e.target.value })}
            />
          </label>
          <label className="field">
            <span>模型名称</span>
            <input
              className="input"
              placeholder="例如 deepseek-chat / gpt-4o-mini"
              value={config.model}
              onChange={(e) => setConfig({ ...config, model: e.target.value })}
            />
          </label>
          <label className="field">
            <span>温度（0–2）</span>
            <input
              className="input"
              type="number"
              step="0.1"
              min={0}
              max={2}
              value={config.temperature}
              onChange={(e) => setConfig({ ...config, temperature: e.target.value })}
            />
          </label>
          <label className="field">
            <span>超时（毫秒）</span>
            <input
              className="input"
              type="number"
              min={5000}
              max={120000}
              step={1000}
              value={config.timeoutMs}
              onChange={(e) => setConfig({ ...config, timeoutMs: e.target.value })}
            />
          </label>
        </div>
        <div className="config-key-row">
          <label className="field config-key-field">
            <span>API 密钥（{hasAiKey ? '已加密保存，留空表示不修改' : '尚未保存'}）</span>
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              placeholder={hasAiKey ? '••••••••••••（输入新密钥可覆盖）' : '请输入 API 密钥'}
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
            />
          </label>
          <div className="config-actions">
            <button className="btn btn-primary" type="button" onClick={() => void saveConfig()}>
              保存配置
            </button>
            <button className="btn" type="button" disabled={busy} onClick={() => void testConnection()}>
              {busy ? '测试中…' : '测试连通性'}
            </button>
            {hasAiKey && (
              <button className="btn btn-danger" type="button" onClick={() => void clearKey()}>
                清除密钥
              </button>
            )}
          </div>
        </div>
        {configMsg && <div className="inline-msg">{configMsg}</div>}
      </section>

      <div className="tabs">
        {(
          [
            ['chat', '对话答疑'],
            ['plan', '计划生成'],
            ['review', '学习复盘']
          ] as ['chat' | 'plan' | 'review', string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={tab === key ? 'tab tab-active' : 'tab'}
            onClick={() => {
              setTab(key)
              setError('')
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <div className="error-banner">{error}</div>}

      {tab === 'chat' && (
        <section className="panel chat-panel">
          <div className="chat-toolbar">
            <label className="inline-field">
              <span>关联计划卡片</span>
              <select className="input input-small" value={chatCardId} onChange={(e) => setChatCardId(e.target.value)}>
                <option value="">不关联</option>
                {data.plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn btn-small" type="button" onClick={clearChat}>
              清空对话
            </button>
          </div>
          <div className="chat-messages">
            {data.chat.length === 0 ? (
              <div className="empty-mini">
                向 AI 提问概念、解题思路或学习顺序建议。回答内容标注为 AI 生成，请自行核实后使用。
              </div>
            ) : (
              data.chat.map((m) => (
                <div key={m.id} className={m.role === 'user' ? 'chat-msg chat-user' : 'chat-msg chat-ai'}>
                  <div className="chat-role">{m.role === 'user' ? '我' : 'AI 生成'}</div>
                  <div className="chat-bubble">{m.content}</div>
                </div>
              ))
            )}
            {chatSending && (
              <div className="chat-msg chat-ai">
                <div className="chat-role">AI 生成</div>
                <div className="chat-bubble chat-streaming">{streamText || '正在生成回答…'}</div>
              </div>
            )}
          </div>
          <div className="chat-input-row">
            <textarea
              className="input textarea"
              rows={2}
              placeholder="输入问题，Ctrl + Enter 发送"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault()
                  void sendChat()
                }
              }}
            />
            <button className="btn btn-primary" type="button" disabled={chatSending} onClick={() => void sendChat()}>
              发送
            </button>
          </div>
        </section>
      )}

      {tab === 'plan' && (
        <section className="panel">
          <div className="panel-title">输入学习目标，由 AI 生成结构化计划草案</div>
          <div className="form-grid">
            <label className="field">
              <span>学习目标</span>
              <input
                className="input"
                placeholder="例如：两周内复习完高等数学第三章并完成 50 道题"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
              />
            </label>
            <label className="field">
              <span>可用时间</span>
              <input
                className="input"
                placeholder="例如：每天 2 小时，周末 4 小时"
                value={availableTime}
                onChange={(e) => setAvailableTime(e.target.value)}
              />
            </label>
            <label className="field">
              <span>截止日期</span>
              <input className="input" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            </label>
          </div>
          <div className="timer-actions">
            <button className="btn btn-primary" type="button" disabled={planBusy} onClick={() => void generatePlan()}>
              {planBusy ? '生成中…' : '生成计划草案'}
            </button>
            {drafts.length > 0 && (
              <button className="btn btn-primary" type="button" onClick={importDrafts}>
                确认并导入 {drafts.length} 张卡片
              </button>
            )}
          </div>
          {drafts.length > 0 && (
            <div className="draft-list">
              {drafts.map((d, idx) => (
                <div key={idx} className="draft-card">
                  <div className="draft-head">
                    <strong>{d.title}</strong>
                    <span className="tag tag-subject">{d.subject}</span>
                    <span className="tag tag-priority-medium">{d.targetMinutes} 分钟</span>
                    <span className="tag">截止 {d.dueDate}</span>
                  </div>
                  {d.notes && <p className="plan-notes">{d.notes}</p>}
                  {d.subtasks.length > 0 && (
                    <ul className="draft-subs">
                      {d.subtasks.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
          {drafts.length === 0 && planRaw && (
            <pre className="raw-output">{planRaw.slice(0, 1200)}</pre>
          )}
        </section>
      )}

      {tab === 'review' && (
        <section className="panel">
          <div className="panel-title">基于真实专注数据生成阶段复盘</div>
          <div className="toolbar">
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
            <button
              className="btn btn-primary"
              type="button"
              disabled={reviewBusy || rangeStats.sessionCount === 0}
              onClick={() => void generateReview()}
            >
              {reviewBusy ? '生成中…' : `生成本${range === 'day' ? '日' : range === 'week' ? '周' : '月'}复盘`}
            </button>
          </div>
          <div className="review-stats">
            <span>{rangeLabel}专注 {Math.round(rangeStats.totalSeconds / 60)} 分钟</span>
            <span>会话 {rangeStats.sessionCount} 次</span>
            <span>中断 {rangeStats.interruptionCount} 次</span>
            <span>专注指数 {rangeStats.focusScore}</span>
          </div>
          {rangeStats.sessionCount === 0 ? (
            <div className="empty-mini">当前周期暂无专注记录，没有可复盘的数据（系统不会虚构内容）。</div>
          ) : (
            <>
              {reviewText && (
                <div className="ai-result">
                  <div className="ai-result-tag">AI 生成内容 · 请结合自身情况判断</div>
                  <div className="ai-result-text">{reviewText}</div>
                </div>
              )}
              {!reviewText && !reviewBusy && (
                <div className="empty-mini">
                  将发送给模型的数据仅包括上方的统计汇总（不含窗口标题与行为明细）。点击“生成复盘”开始。
                </div>
              )}
            </>
          )}
        </section>
      )}

      <p className="view-footnote">
        AI 输出均标注为“AI 生成”，计划导入前需要人工确认；服务不可用时会给出错误提示，不影响手动计划、计时与看板功能。
      </p>
    </div>
  )
}
