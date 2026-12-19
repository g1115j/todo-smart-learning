import type { AIRequest, AIResult } from '../shared/types'
import { getAiKey } from './store'

function endpoint(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '')
  if (!trimmed) return ''
  if (/\/chat\/completions$/i.test(trimmed)) return trimmed
  return `${trimmed}/chat/completions`
}

function errorDetail(text: string): string {
  let detail = text.slice(0, 300)
  try {
    const j = JSON.parse(text) as { error?: { message?: string } | string }
    if (typeof j.error === 'string') detail = j.error
    else if (j.error?.message) detail = j.error.message
  } catch {
    // 保留原始响应片段
  }
  return detail
}

async function prepare(req: AIRequest): Promise<{ url: string; key: string } | { error: string }> {
  const url = endpoint(req.baseUrl)
  if (!url) return { error: '未配置模型服务地址（Base URL）' }
  if (!req.model.trim()) return { error: '未配置模型名称' }
  const key = (req.apiKey ?? '').trim() || (await getAiKey())
  if (!key) return { error: '未配置 API 密钥' }
  return { url, key }
}

export async function callAi(req: AIRequest): Promise<AIResult> {
  const prepared = await prepare(req)
  if ('error' in prepared) return { ok: false, error: prepared.error }
  const { url, key } = prepared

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
      return { ok: false, error: `服务返回 ${resp.status}：${errorDetail(text)}` }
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

/** 流式对话补全：按 OpenAI SSE 协议读取增量，同时兼容忽略 stream 参数直接返回 JSON 的服务 */
export async function callAiStream(req: AIRequest, onDelta: (delta: string) => void): Promise<AIResult> {
  const prepared = await prepare(req)
  if ('error' in prepared) return { ok: false, error: prepared.error }
  const { url, key } = prepared

  const controller = new AbortController()
  const timeout = Math.max(5000, req.timeoutMs || 30000)
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream, application/json',
        Authorization: `Bearer ${key}`
      },
      body: JSON.stringify({
        model: req.model.trim(),
        messages: req.messages,
        temperature: req.temperature,
        max_tokens: req.maxTokens ?? 2048,
        stream: true
      }),
      signal: controller.signal
    })
    if (!resp.ok) {
      const text = await resp.text()
      return { ok: false, error: `服务返回 ${resp.status}：${errorDetail(text)}` }
    }
    const contentType = (resp.headers.get('content-type') ?? '').toLowerCase()
    if (!resp.body || !contentType.includes('text/event-stream')) {
      const text = await resp.text()
      try {
        const json = JSON.parse(text) as {
          choices?: { message?: { content?: string } }[]
          error?: { message?: string }
        }
        const content = json.choices?.[0]?.message?.content
        if (typeof content !== 'string' || !content.trim()) {
          return { ok: false, error: json.error?.message || '模型返回内容为空' }
        }
        onDelta(content)
        return { ok: true, text: content }
      } catch {
        return { ok: false, error: `服务返回格式无法解析：${errorDetail(text)}` }
      }
    }

    const reader = resp.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let content = ''
    let streamError = ''

    const handleLine = (rawLine: string): void => {
      const line = rawLine.trim()
      if (!line.startsWith('data:')) return
      const data = line.slice(5).trim()
      if (!data || data === '[DONE]') return
      try {
        const json = JSON.parse(data) as {
          choices?: { delta?: { content?: string }; message?: { content?: string }; text?: string }[]
          error?: { message?: string }
        }
        if (json.error?.message) streamError = json.error.message
        const choice = json.choices?.[0]
        const delta = choice?.delta?.content ?? choice?.message?.content ?? choice?.text ?? ''
        if (typeof delta === 'string' && delta) {
          content += delta
          onDelta(delta)
        }
      } catch {
        // 忽略心跳或无法解析的分片
      }
    }

    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let idx = buffer.indexOf('\n')
      while (idx >= 0) {
        handleLine(buffer.slice(0, idx))
        buffer = buffer.slice(idx + 1)
        idx = buffer.indexOf('\n')
      }
    }
    buffer += decoder.decode()
    if (buffer.trim()) handleLine(buffer)

    if (streamError && !content.trim()) return { ok: false, error: streamError }
    if (!content.trim()) return { ok: false, error: streamError || '模型返回内容为空' }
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
