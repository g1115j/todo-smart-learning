import type { AIRequest, AIResult } from '../shared/types'
import { getAiKey } from './store'

function endpoint(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '')
  if (!trimmed) return ''
  if (/\/chat\/completions$/i.test(trimmed)) return trimmed
  return `${trimmed}/chat/completions`
}

export async function callAi(req: AIRequest): Promise<AIResult> {
  const url = endpoint(req.baseUrl)
  if (!url) return { ok: false, error: '未配置模型服务地址（Base URL）' }
  if (!req.model.trim()) return { ok: false, error: '未配置模型名称' }
  const key = (req.apiKey ?? '').trim() || (await getAiKey())
  if (!key) return { ok: false, error: '未配置 API 密钥' }

  const controller = new AbortController()
  const timeout = Math.max(5000, req.timeoutMs || 30000)
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`
      },
      body: JSON.stringify({
        model: req.model.trim(),
        messages: req.messages,
        temperature: req.temperature,
        max_tokens: req.maxTokens ?? 2048,
        stream: false
      }),
      signal: controller.signal
    })
    const text = await resp.text()
    if (!resp.ok) {
      let detail = text.slice(0, 300)
      try {
        const j = JSON.parse(text) as { error?: { message?: string } | string }
        if (typeof j.error === 'string') detail = j.error
        else if (j.error?.message) detail = j.error.message
      } catch {
        // 保留原始响应片段
      }
      return { ok: false, error: `服务返回 ${resp.status}：${detail}` }
    }
    const json = JSON.parse(text) as {
      choices?: { message?: { content?: string } }[]
      error?: { message?: string }
    }
    const content = json.choices?.[0]?.message?.content
    if (typeof content !== 'string' || !content.trim()) {
      return { ok: false, error: json.error?.message || '模型返回内容为空' }
    }
    return { ok: true, text: content }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, error: `请求超时（${Math.round(timeout / 1000)} 秒）` }
    }
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  } finally {
    clearTimeout(timer)
  }
}
