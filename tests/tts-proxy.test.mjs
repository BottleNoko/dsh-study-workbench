import assert from 'node:assert/strict'
import test from 'node:test'
import { getPreferences, readState, updatePreferences } from '../src/core/state-store.js'
import {
  normalizeTtsConfig,
  redactTtsConfig,
  synthesizeExternalSpeech,
  validateTtsBaseUrl,
} from '../src/core/tts-proxy.js'
import { createTempStudyDir } from './helpers/fixture.js'

test('validateTtsBaseUrl 放行本机回环 HTTP 与公网 HTTPS，严防内网 SSRF 与非法协议', () => {
  assert.equal(validateTtsBaseUrl('http://127.0.0.1:8880/v1/'), 'http://127.0.0.1:8880/v1')
  assert.equal(validateTtsBaseUrl('http://localhost:5050/v1'), 'http://localhost:5050/v1')
  assert.equal(validateTtsBaseUrl('https://api.example.com/v1/'), 'https://api.example.com/v1')

  // 拦截明文远程 HTTP、内网 IP HTTPS、元数据地址、内嵌密码与 file 协议
  assert.throws(() => validateTtsBaseUrl('http://192.168.1.5:8880/v1'), /回环/)
  assert.throws(() => validateTtsBaseUrl('http://169.254.169.254/latest/meta-data'), /回环/)
  assert.throws(() => validateTtsBaseUrl('https://10.0.0.1/v1'), /私有内网/)
  assert.throws(() => validateTtsBaseUrl('https://192.168.0.10/v1'), /私有内网/)
  assert.throws(() => validateTtsBaseUrl('https://user:pass@api.example.com/v1'), /用户名或密码/)
  assert.throws(() => validateTtsBaseUrl('file:///etc/passwd'), /协议/)
})

test('preferences.ttsConfig 支持原子读写、apiKey 脱敏回显、保留原密钥与清空密钥', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-tts-pref-')
  try {
    const saved = await updatePreferences(dir, {
      ttsConfig: {
        mode: 'external',
        baseUrl: 'http://127.0.0.1:8880/v1',
        model: 'kokoro',
        voice: 'zf_xiaoxiao',
        apiKey: 'sk-secret-123',
      },
    })
    // 对外返回已脱敏，绝不回显明文 apiKey
    assert.equal(saved.ttsConfig.mode, 'external')
    assert.equal(saved.ttsConfig.apiKey, '')
    assert.equal(saved.ttsConfig.hasApiKey, true)

    // 仅改音色不传 apiKey -> 保留磁盘原密钥
    const updated = await updatePreferences(dir, {
      ttsConfig: { voice: 'zf_xiaoyi' },
    })
    assert.equal(updated.ttsConfig.voice, 'zf_xiaoyi')
    assert.equal(updated.ttsConfig.hasApiKey, true)
    const secretView = getPreferences(await readState(dir), { includeSecret: true })
    assert.equal(secretView.ttsConfig.apiKey, 'sk-secret-123')

    // 显式 clearApiKey: true -> 清空密钥
    const cleared = await updatePreferences(dir, {
      ttsConfig: { clearApiKey: true },
    })
    assert.equal(cleared.ttsConfig.hasApiKey, false)
    const secretAfter = getPreferences(await readState(dir), { includeSecret: true })
    assert.equal(secretAfter.ttsConfig.apiKey, '')
  } finally {
    await cleanup()
  }
})

test('synthesizeExternalSpeech 正确组装 OpenAI TTS 请求并拦截非音频响应与空音频', async () => {
  let capturedUrl = ''
  let capturedInit = null
  const mockAudio = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00])

  const res = await synthesizeExternalSpeech(
    {
      mode: 'external',
      baseUrl: 'http://127.0.0.1:8880/v1',
      model: 'kokoro',
      voice: 'zf_xiaoxiao',
      apiKey: 'local-key',
    },
    { text: '你好，自考加油', speed: 1.25 },
    {
      fetchImpl: async (url, init) => {
        capturedUrl = url
        capturedInit = init
        return new Response(mockAudio, {
          status: 200,
          headers: { 'content-type': 'audio/mpeg' },
        })
      },
    },
  )

  assert.equal(capturedUrl, 'http://127.0.0.1:8880/v1/audio/speech')
  assert.equal(capturedInit.redirect, 'error')
  assert.equal(capturedInit.headers.authorization, 'Bearer local-key')
  const sentBody = JSON.parse(capturedInit.body)
  assert.equal(sentBody.model, 'kokoro')
  assert.equal(sentBody.voice, 'zf_xiaoxiao')
  assert.equal(sentBody.speed, 1.25)
  assert.equal(res.contentType, 'audio/mpeg')
  assert.equal(res.audioBuffer.byteLength, 6)

  // 返回 text/html 错误页时拒绝
  await assert.rejects(
    () =>
      synthesizeExternalSpeech(
        { baseUrl: 'http://127.0.0.1:8880/v1', model: 'kokoro', voice: 'zf_xiaoxiao' },
        { text: '测试' },
        {
          fetchImpl: async () => new Response('<html>oops</html>', { status: 200, headers: { 'content-type': 'text/html' } }),
        },
      ),
    /非音频/,
  )

  // normalizeTtsConfig 与 redactTtsConfig 基础健壮性
  const norm = normalizeTtsConfig({ mode: 'browser' })
  assert.equal(redactTtsConfig(norm).hasApiKey, false)
})

test('v1.6.0 审计回归: 换址不继承旧密钥(P0-01)、IPv4映射IPv6与DNS私网拦截(P0-02)、fc域名放行(P2-01)、空音频与超8MB流拦截(P1-01)', async () => {
  // P0-01: 更换 baseUrl 时绝不继承原服务的 apiKey
  const prev = { mode: 'external', baseUrl: 'http://127.0.0.1:8880/v1', model: 'kokoro', voice: 'zf_xiaoxiao', apiKey: 'secret-A' }
  const switched = normalizeTtsConfig({ baseUrl: 'https://api.example.com/v1' }, prev)
  assert.equal(switched.apiKey, '')
  const sameHost = normalizeTtsConfig({ voice: 'zf_xiaoyi' }, prev)
  assert.equal(sameHost.apiKey, 'secret-A')

  // P0-02 + P2-01: IPv4-mapped IPv6 / :: 被拒绝，正常以 fc/fd 开头的域名被放行
  assert.throws(() => validateTtsBaseUrl('https://[::ffff:127.0.0.1]/v1'), /私有内网/)
  assert.throws(() => validateTtsBaseUrl('https://[::]/v1'), /私有内网/)
  assert.equal(validateTtsBaseUrl('https://fcdn.example.com/v1/'), 'https://fcdn.example.com/v1')

  // P0-02: DNS 解析结果落入私网 IP 时拒绝连接
  await assert.rejects(
    () =>
      synthesizeExternalSpeech(
        { baseUrl: 'https://evil.example.com/v1', model: 'tts-1', voice: 'alloy' },
        { text: '测试' },
        {
          lookupImpl: async () => [{ address: '10.0.0.8', family: 4 }],
          fetchImpl: async () => {
            throw new Error('should not call fetch')
          },
        },
      ),
    /私有内网/,
  )

  // P1-01 + P2-02: 空音频与超 8 MB 流式响应均被拒绝
  await assert.rejects(
    () =>
      synthesizeExternalSpeech(
        { baseUrl: 'http://127.0.0.1:8880/v1', model: 'kokoro', voice: 'zf_xiaoxiao' },
        { text: '空音频测试' },
        { fetchImpl: async () => new Response(new Uint8Array(0), { status: 200, headers: { 'content-type': 'audio/mpeg' } }) },
      ),
    /空音频/,
  )

  await assert.rejects(
    () =>
      synthesizeExternalSpeech(
        { baseUrl: 'http://127.0.0.1:8880/v1', model: 'kokoro', voice: 'zf_xiaoxiao' },
        { text: '超限音频测试' },
        {
          fetchImpl: async () =>
            new Response(new Uint8Array([1, 2, 3]), {
              status: 200,
              headers: { 'content-type': 'audio/mpeg', 'content-length': String(9 * 1024 * 1024) },
            }),
        },
      ),
    /8 MB/,
  )
})
