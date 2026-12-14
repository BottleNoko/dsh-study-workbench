import { lookup as dnsLookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { WorkbenchError } from './workspace.js'

export const ALLOWED_TTS_MODES = new Set(['browser', 'external'])
export const MAX_TTS_TEXT_CHARS = 1500
export const MAX_TTS_AUDIO_BYTES = 8 * 1024 * 1024

const CONTROL_CHAR_RE = /[\r\n\t\x00-\x1f\x7f]/
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])

export const DEFAULT_TTS_CONFIG = Object.freeze({
  mode: 'browser',
  baseUrl: 'http://127.0.0.1:8880/v1',
  model: 'kokoro',
  voice: 'zf_xiaoxiao',
  apiKey: '',
})

function isPrivateIpv4(ip) {
  const parts = ip.split('.').map((n) => Number(n))
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true
  const [a, b] = parts
  if (a === 0) return true // 0.0.0.0/8
  if (a === 10) return true // 10.0.0.0/8
  if (a === 127) return true // 127.0.0.0/8
  if (a === 169 && b === 254) return true // 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true // 172.16.0.0/12
  if (a === 192 && b === 168) return true // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true // 100.64.0.0/10 CGNAT
  if (a >= 224) return true // multicast / reserved
  return false
}

export function isPrivateIpAddress(rawIp) {
  const ip = String(rawIp || '').trim().toLowerCase().replace(/^\[|\]$/g, '')
  const family = isIP(ip)
  if (family === 4) return isPrivateIpv4(ip)
  if (family === 6) {
    if (ip === '::' || ip === '::1') return true
    // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
    const mappedDot = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)
    if (mappedDot) return isPrivateIpv4(mappedDot[1])
    const mappedHex = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i)
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16)
      const lo = parseInt(mappedHex[2], 16)
      const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`
      return isPrivateIpv4(v4)
    }
    const firstHextet = parseInt(ip.split(':')[0] || '0', 16)
    // ULA fc00::/7 (0xfc00..0xfdff) & link-local fe80::/10 (0xfe80..0xfebf) & multicast ff00::/8
    if ((firstHextet & 0xfe00) === 0xfc00) return true
    if ((firstHextet & 0xffc0) === 0xfe80) return true
    if ((firstHextet & 0xff00) === 0xff00) return true
    return false
  }
  return false
}

function isBlockedHttpsHostname(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '')
  if (!h) return true
  if (h === 'localhost' || h.endsWith('.localhost')) return true
  if (isIP(h)) return isPrivateIpAddress(h)
  return false
}

export function validateTtsBaseUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new WorkbenchError('INVALID_TTS_CONFIG', 'TTS 服务地址不能为空', 400)
  }
  const trimmed = rawUrl.trim()
  if (trimmed.length > 300 || CONTROL_CHAR_RE.test(trimmed)) {
    throw new WorkbenchError('INVALID_TTS_CONFIG', 'TTS 服务地址格式无效', 400)
  }
  let parsed
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new WorkbenchError('INVALID_TTS_CONFIG', 'TTS 服务地址不是合法的 URL 格式', 400)
  }
  if (parsed.username || parsed.password) {
    throw new WorkbenchError('INVALID_TTS_CONFIG', 'TTS 服务地址禁止包含内嵌用户名或密码', 400)
  }
  if (parsed.protocol === 'http:') {
    if (!LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
      throw new WorkbenchError('INVALID_TTS_CONFIG', '明文 HTTP 仅允许本机回环地址（127.0.0.1 / localhost / ::1），远程服务请使用 HTTPS', 400)
    }
  } else if (parsed.protocol === 'https:') {
    if (isBlockedHttpsHostname(parsed.hostname)) {
      throw new WorkbenchError('INVALID_TTS_CONFIG', 'HTTPS 地址禁止指向私有内网或本机保留地址', 400)
    }
  } else {
    throw new WorkbenchError('INVALID_TTS_CONFIG', `不支持的 TTS 协议: ${parsed.protocol}`, 400)
  }
  return parsed.toString().replace(/\/+$/, '')
}

function assertCleanField(val, name, maxLen = 100) {
  if (typeof val !== 'string') {
    throw new WorkbenchError('INVALID_TTS_CONFIG', `${name} 必须为字符串`, 400)
  }
  if (CONTROL_CHAR_RE.test(val)) {
    throw new WorkbenchError('INVALID_TTS_CONFIG', `${name} 不能包含换行或控制字符`, 400)
  }
  const trimmed = val.trim()
  if (!trimmed || trimmed.length > maxLen) {
    throw new WorkbenchError('INVALID_TTS_CONFIG', `${name} 不能为空且不能超过 ${maxLen} 字`, 400)
  }
  return trimmed
}

export function normalizeTtsConfig(raw, prev = DEFAULT_TTS_CONFIG) {
  const base = prev && typeof prev === 'object' ? { ...DEFAULT_TTS_CONFIG, ...prev } : { ...DEFAULT_TTS_CONFIG }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new WorkbenchError('INVALID_TTS_CONFIG', 'ttsConfig 必须为对象', 400)
  }

  const mode = raw.mode === undefined ? base.mode : raw.mode
  if (typeof mode !== 'string' || !ALLOWED_TTS_MODES.has(mode)) {
    throw new WorkbenchError('INVALID_TTS_CONFIG', 'ttsConfig.mode 必须为 browser 或 external', 400)
  }

  const prevNormalizedUrl = (() => {
    try {
      return validateTtsBaseUrl(base.baseUrl)
    } catch {
      return ''
    }
  })()

  const baseUrl = raw.baseUrl === undefined
    ? base.baseUrl
    : validateTtsBaseUrl(raw.baseUrl)
  if (mode === 'external') {
    validateTtsBaseUrl(baseUrl)
  }

  const model = raw.model === undefined ? base.model : assertCleanField(raw.model, 'ttsConfig.model', 100)
  const voice = raw.voice === undefined ? base.voice : assertCleanField(raw.voice, 'ttsConfig.voice', 100)

  // P0-01: 密钥严格与规范化服务地址绑定，更换服务地址时禁止自动继承旧密钥
  const sameEndpoint = Boolean(prevNormalizedUrl && baseUrl === prevNormalizedUrl)
  let apiKey = sameEndpoint && typeof base.apiKey === 'string' ? base.apiKey : ''
  if (raw.clearApiKey === true) {
    apiKey = ''
  } else if (raw.apiKey !== undefined) {
    if (typeof raw.apiKey !== 'string' || raw.apiKey.length > 300 || CONTROL_CHAR_RE.test(raw.apiKey)) {
      throw new WorkbenchError('INVALID_TTS_CONFIG', 'ttsConfig.apiKey 格式无效', 400)
    }
    if (raw.apiKey.trim()) {
      apiKey = raw.apiKey.trim()
    }
  }

  return { mode, baseUrl, model, voice, apiKey }
}

export function redactTtsConfig(cfg) {
  const safe = cfg && typeof cfg === 'object' ? { ...DEFAULT_TTS_CONFIG, ...cfg } : { ...DEFAULT_TTS_CONFIG }
  return {
    mode: ALLOWED_TTS_MODES.has(safe.mode) ? safe.mode : 'browser',
    baseUrl: typeof safe.baseUrl === 'string' ? safe.baseUrl : DEFAULT_TTS_CONFIG.baseUrl,
    model: typeof safe.model === 'string' ? safe.model : DEFAULT_TTS_CONFIG.model,
    voice: typeof safe.voice === 'string' ? safe.voice : DEFAULT_TTS_CONFIG.voice,
    apiKey: '',
    hasApiKey: Boolean(typeof safe.apiKey === 'string' && safe.apiKey.trim()),
  }
}

async function readResponseBytesWithLimit(res, maxBytes) {
  const contentLenHeader = res.headers?.get?.('content-length')
  if (contentLenHeader) {
    const declared = Number(contentLenHeader)
    if (Number.isFinite(declared) && declared > maxBytes) {
      try {
        await res.body?.cancel?.()
      } catch {
        // ignore
      }
      throw new WorkbenchError('TTS_AUDIO_TOO_LARGE', '外置 TTS 返回音频超过 8 MB 上限', 502)
    }
  }

  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader()
    const chunks = []
    let total = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        const buf = Buffer.from(value)
        total += buf.byteLength
        if (total > maxBytes) {
          await reader.cancel().catch(() => {})
          throw new WorkbenchError('TTS_AUDIO_TOO_LARGE', '外置 TTS 返回音频超过 8 MB 上限', 502)
        }
        chunks.push(buf)
      }
      return Buffer.concat(chunks, total)
    } finally {
      try {
        reader.releaseLock()
      } catch {
        // ignore
      }
    }
  }

  const arrayBuf = await res.arrayBuffer()
  const audioBuffer = Buffer.from(arrayBuf)
  if (audioBuffer.byteLength > maxBytes) {
    throw new WorkbenchError('TTS_AUDIO_TOO_LARGE', '外置 TTS 返回音频超过 8 MB 上限', 502)
  }
  return audioBuffer
}

export async function synthesizeExternalSpeech(
  ttsConfig,
  { text, speed = 1.0 },
  { fetchImpl = globalThis.fetch, lookupImpl = null, timeoutMs = 20_000 } = {},
) {
  if (typeof fetchImpl !== 'function') {
    throw new WorkbenchError('TTS_UNAVAILABLE', '当前运行环境不支持 fetch', 503)
  }
  const cleanText = typeof text === 'string' ? text.trim() : ''
  if (!cleanText || cleanText.length > MAX_TTS_TEXT_CHARS) {
    throw new WorkbenchError('INVALID_INPUT', `朗读文本不能为空且不能超过 ${MAX_TTS_TEXT_CHARS} 字`, 400)
  }
  if (typeof speed !== 'number' || !Number.isFinite(speed) || speed < 0.5 || speed > 2.0) {
    throw new WorkbenchError('INVALID_INPUT', '朗读语速 speed 必须为 0.5..2.0 的数字', 400)
  }

  const baseUrl = validateTtsBaseUrl(ttsConfig?.baseUrl)
  const parsedUrl = new URL(baseUrl)
  // P0-02: HTTPS 远程域名在发起连接前执行 DNS 解析校验，阻断解析至私网/回环地址的 SSRF
  if (parsedUrl.protocol === 'https:' && !isIP(parsedUrl.hostname)) {
    const resolver = lookupImpl || (fetchImpl === globalThis.fetch ? dnsLookup : null)
    if (resolver) {
      let records = []
      try {
        records = await resolver(parsedUrl.hostname, { all: true })
      } catch {
        throw new WorkbenchError('TTS_REQUEST_FAILED', '外置 TTS 域名解析失败，请检查服务地址', 502)
      }
      if (!Array.isArray(records) || records.length === 0 || records.some((r) => isPrivateIpAddress(r?.address))) {
        throw new WorkbenchError('INVALID_TTS_CONFIG', 'HTTPS 地址解析结果包含私有内网或本机保留地址，已拒绝连接', 400)
      }
    }
  }

  const model = assertCleanField(ttsConfig?.model || DEFAULT_TTS_CONFIG.model, 'ttsConfig.model', 100)
  const voice = assertCleanField(ttsConfig?.voice || DEFAULT_TTS_CONFIG.voice, 'ttsConfig.voice', 100)
  const apiKey = typeof ttsConfig?.apiKey === 'string' ? ttsConfig.apiKey.trim() : ''

  const endpoint = /\/audio\/speech$/i.test(baseUrl) ? baseUrl : `${baseUrl}/audio/speech`
  const headers = { 'content-type': 'application/json' }
  if (apiKey) {
    headers.authorization = `Bearer ${apiKey}`
  }

  let res
  try {
    res = await fetchImpl(endpoint, {
      method: 'POST',
      headers,
      redirect: 'error',
      signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(timeoutMs)
        : undefined,
      body: JSON.stringify({
        model,
        input: cleanText,
        voice,
        response_format: 'mp3',
        speed,
      }),
    })
  } catch {
    throw new WorkbenchError('TTS_REQUEST_FAILED', '无法连接外置 TTS 服务，请确认本地语音服务已启动且地址正确', 502)
  }

  if (!res.ok) {
    try {
      await res.body?.cancel?.()
    } catch {
      // ignore
    }
    throw new WorkbenchError('TTS_UPSTREAM_ERROR', `外置 TTS 服务返回异常状态（HTTP ${res.status}），请检查模型名、音色与认证配置`, 502)
  }

  const contentType = String(res.headers?.get?.('content-type') || 'audio/mpeg').split(';')[0].trim().toLowerCase()
  if (contentType.startsWith('text/') || contentType === 'application/json') {
    try {
      await res.body?.cancel?.()
    } catch {
      // ignore
    }
    throw new WorkbenchError('TTS_INVALID_AUDIO', `外置 TTS 返回了非音频内容（${contentType}），请检查服务地址与模型名`, 502)
  }

  const audioBuffer = await readResponseBytesWithLimit(res, MAX_TTS_AUDIO_BYTES)
  if (audioBuffer.byteLength === 0) {
    throw new WorkbenchError('TTS_EMPTY_AUDIO', '外置 TTS 返回了空音频', 502)
  }

  return {
    audioBuffer,
    contentType: contentType.startsWith('audio/') || contentType === 'application/octet-stream' ? contentType : 'audio/mpeg',
  }
}
