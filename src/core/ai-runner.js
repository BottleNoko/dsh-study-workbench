import { WorkbenchError } from './workspace.js'

function extractTextFromResponse(res) {
  if (typeof res === 'string') return res
  if (!res || typeof res !== 'object') return ''
  if (typeof res.text === 'string') return res.text
  if (typeof res.content === 'string') return res.content
  if (Array.isArray(res.content)) {
    return res.content
      .map((part) => (typeof part === 'string' ? part : part?.text || part?.content || ''))
      .join('')
  }
  if (res.message) return extractTextFromResponse(res.message)
  if (Array.isArray(res.choices) && res.choices[0]) {
    return extractTextFromResponse(res.choices[0].message || res.choices[0])
  }
  if (Array.isArray(res.output)) {
    return res.output.map(extractTextFromResponse).join('')
  }
  return ''
}

async function consumeStreamOrValue(result) {
  if (result && typeof result[Symbol.asyncIterator] === 'function') {
    let text = ''
    for await (const chunk of result) {
      if (typeof chunk === 'string') {
        text += chunk
      } else if (chunk && typeof chunk === 'object') {
        const t = String(chunk.type || '').toLowerCase()
        if (t === 'error' || chunk.error) {
          const errMsg = typeof chunk.error === 'string'
            ? chunk.error
            : chunk.error?.message || chunk.message || JSON.stringify(chunk.error || chunk)
          throw new Error(errMsg)
        }
        // 过滤思考链 / 推理过程事件，保留所有正文文本事件
        if (t.includes('reason') || t.includes('think') || t.includes('thought')) continue
        if (typeof chunk.textDelta === 'string') text += chunk.textDelta
        else if (typeof chunk.text === 'string') text += chunk.text
        else if (typeof chunk.content === 'string') text += chunk.content
        else if (typeof chunk.delta === 'string') text += chunk.delta
        else if (chunk.delta && typeof chunk.delta.text === 'string') text += chunk.delta.text
        else if (chunk.delta && typeof chunk.delta.content === 'string') text += chunk.delta.content
        else if (chunk.message) {
          const msgText = extractTextFromResponse(chunk.message)
          if (msgText) text = msgText
        }
      }
    }
    return text.trim()
  }
  const awaited = await result
  return extractTextFromResponse(awaited).trim()
}

async function pickDefaultProviderAndModel(llm) {
  let providers = []
  try {
    if (typeof llm.listProviders === 'function') {
      const list = await llm.listProviders()
      if (Array.isArray(list)) {
        providers = list.map((p) => (typeof p === 'string' ? p : p?.id || p?.name || p?.provider)).filter(Boolean)
      }
    }
  } catch {
    // ignore
  }

  // 优先已登录的账号路由（deepseek-account），其次其他可用 provider
  providers.sort((a, b) => {
    const aAcc = String(a).includes('account') ? 0 : 1
    const bAcc = String(b).includes('account') ? 0 : 1
    return aAcc - bAcc
  })

  for (const provider of providers) {
    try {
      if (typeof llm.listModels === 'function') {
        const list = await llm.listModels(provider)
        if (Array.isArray(list) && list.length > 0) {
          const first = list[0]
          const model = typeof first === 'string' ? first : first?.id || first?.name || first?.model
          if (model) return { provider, model, providers }
        }
      }
    } catch {
      // try next provider
    }
  }

  // 回退尝试无参 discoverModels / listModels
  try {
    const fn = typeof llm.discoverModels === 'function' ? llm.discoverModels : llm.listModels
    if (typeof fn === 'function') {
      const list = await fn.call(llm)
      if (Array.isArray(list) && list.length > 0) {
        const first = list[0]
        const model = typeof first === 'string' ? first : first?.id || first?.name || first?.model
        const provider = first?.provider || providers[0] || ''
        if (model) return { provider, model, providers }
      }
    }
  } catch {
    // ignore
  }

  return { provider: providers[0] || '', model: '', providers }
}

export async function inspectLlmService(ctx) {
  const llm = ctx && typeof ctx.get === 'function' ? ctx.get('llm') : null
  if (!llm) {
    return { available: false, reason: '当前 DSH 宿主未提供 llm 服务', provider: '', model: '', providers: [], models: [] }
  }
  const picked = await pickDefaultProviderAndModel(llm)
  let models = []
  try {
    if (typeof llm.listModels === 'function' && picked.provider) {
      const raw = await llm.listModels(picked.provider)
      if (Array.isArray(raw)) {
        models = raw.map((m) => ({
          id: m?.id || m?.name || m?.model || String(m),
          modalities: m?.modalities || m?.inputModalities || m?.capabilities || null,
          supportsImage: Boolean(
            m?.vision ||
            m?.supportsImage ||
            (Array.isArray(m?.modalities) && m.modalities.includes('image')) ||
            (Array.isArray(m?.inputModalities) && m.inputModalities.includes('image')) ||
            (m?.capabilities && (m.capabilities.image || m.capabilities.vision)),
          ),
        }))
      }
    }
  } catch {
    // ignore
  }
  return {
    available: Boolean(picked.provider || picked.model),
    provider: picked.provider,
    model: picked.model,
    providers: picked.providers,
    models,
  }
}

/**
 * 调用 DSH 宿主内置 llm 服务执行一次文本生成（零复制粘贴核心）。
 */
export async function invokeHostLlm(ctx, { systemPrompt = '', userPrompt, maxTokens = 2000 }) {
  const llm = ctx && typeof ctx.get === 'function' ? ctx.get('llm') : null
  if (!llm) {
    throw new WorkbenchError('LLM_UNAVAILABLE', '当前 DSH 宿主未启用内置 llm 服务，请先在 DSH 中登录模型。', 503)
  }

  const picked = await pickDefaultProviderAndModel(llm)
  const provider = picked.provider || 'deepseek-account'
  const model = picked.model || 'deepseek-chat'

  const messages = []
  if (systemPrompt) messages.push({ role: 'system', content: systemPrompt })
  messages.push({ role: 'user', content: userPrompt })

  const dshMessages = [
    { role: 'user', content: [{ type: 'text', text: userPrompt }] },
  ]

  const callCandidates = [
    async () => {
      if (typeof llm.stream === 'function') {
        const cfg = typeof llm.resolveCallConfig === 'function'
          ? await llm.resolveCallConfig({ provider, model }).catch(() => ({ provider, model }))
          : { provider, model }
        return consumeStreamOrValue(
          await llm.stream({
            ...cfg,
            provider,
            model,
            system: systemPrompt || undefined,
            systemPrompt: systemPrompt || undefined,
            messages: dshMessages,
            maxTokens,
          }),
        )
      }
      return null
    },
    async () => {
      if (typeof llm.stream === 'function') {
        return consumeStreamOrValue(
          await llm.stream({
            provider,
            model,
            messages,
            maxTokens,
          }),
        )
      }
      return null
    },
    async () => {
      if (typeof llm.generateText === 'function') {
        return consumeStreamOrValue(
          await llm.generateText({ provider, model, system: systemPrompt, prompt: userPrompt, messages, maxTokens }),
        )
      }
      return null
    },
  ]

  let lastErr = null
  for (const run of callCandidates) {
    try {
      const text = await run()
      if (typeof text === 'string' && text.trim()) {
        return { text: text.trim(), provider, model }
      }
    } catch (err) {
      lastErr = err
    }
  }

  throw new WorkbenchError(
    'LLM_CALL_FAILED',
    `内置 AI 调用失败（${provider}/${model}）：${lastErr?.message || '模型返回为空，请确认已在 DSH 中登录账号'}`,
    502,
  )
}

function parseDataUrl(dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i)
  if (!m) {
    throw new WorkbenchError('INVALID_IMAGE', '图片必须为合法的 base64 DataURL（JPG/PNG/WebP）', 400)
  }
  return { mimeType: m[1].toLowerCase(), base64: m[2].replace(/\s+/g, '') }
}

/**
 * 调用 DSH 宿主支持图像模态的模型（如 deepseek-flash）进行书页照片/扫描件直接识图。
 */
export async function invokeHostVisionLlm(ctx, { images = [], systemPrompt = '', userPrompt, maxTokens = 4000 }) {
  const llm = ctx && typeof ctx.get === 'function' ? ctx.get('llm') : null
  if (!llm) {
    throw new WorkbenchError('LLM_UNAVAILABLE', '当前 DSH 宿主未启用内置 llm 服务，无法直接识图。', 503)
  }
  if (!Array.isArray(images) || images.length === 0 || images.length > 8) {
    throw new WorkbenchError('INVALID_IMAGE', '单次识图请上传 1..8 张图片', 400)
  }

  const parsedImages = images.map((item) => parseDataUrl(typeof item === 'string' ? item : item?.dataUrl))
  const info = await inspectLlmService(ctx)
  const visionModel = (info.models || []).find((m) => m.supportsImage)?.id || info.model || 'deepseek-flash'
  const provider = info.provider || 'deepseek-account'

  const dataUri = (img) => `data:${img.mimeType};base64,${img.base64}`

  const formats = [
    // 格式 1：DSH / AI SDK 标准 image part（mediaType + base64 data）
    [
      ...parsedImages.map((img) => ({ type: 'image', mediaType: img.mimeType, data: img.base64 })),
      { type: 'text', text: userPrompt },
    ],
    // 格式 2：DSH image part（image: dataUri）
    [
      ...parsedImages.map((img) => ({ type: 'image', image: dataUri(img), mediaType: img.mimeType })),
      { type: 'text', text: userPrompt },
    ],
    // 格式 3：DSH image part（bytes Uint8Array）
    [
      ...parsedImages.map((img) => ({ type: 'image', mediaType: img.mimeType, data: new Uint8Array(Buffer.from(img.base64, 'base64')) })),
      { type: 'text', text: userPrompt },
    ],
  ]

  const cfg = typeof llm.resolveCallConfig === 'function'
    ? await llm.resolveCallConfig({ provider, model: visionModel }).catch(() => ({ provider, model: visionModel }))
    : { provider, model: visionModel }

  const errors = []
  for (let i = 0; i < formats.length; i += 1) {
    const contentParts = formats[i]
    try {
      if (typeof llm.stream === 'function') {
        const streamRes = await llm.stream({
          ...cfg,
          provider,
          model: visionModel,
          system: systemPrompt || undefined,
          systemPrompt: systemPrompt || undefined,
          messages: [{ role: 'user', content: contentParts }],
          maxTokens,
        })
        const seen = []
        let text = ''
        if (streamRes && typeof streamRes[Symbol.asyncIterator] === 'function') {
          for await (const chunk of streamRes) {
            if (seen.length < 4) seen.push(chunk && typeof chunk === 'object' ? JSON.stringify(chunk).slice(0, 140) : typeof chunk)
            if (typeof chunk === 'string') text += chunk
            else if (chunk && typeof chunk === 'object') {
              const t = String(chunk.type || '').toLowerCase()
              if (t === 'error' || chunk.error) throw new Error(typeof chunk.error === 'string' ? chunk.error : chunk.error?.message || JSON.stringify(chunk))
              if (t.includes('reason') || t.includes('think') || t.includes('thought')) continue
              if (typeof chunk.textDelta === 'string') text += chunk.textDelta
              else if (typeof chunk.text === 'string') text += chunk.text
              else if (typeof chunk.content === 'string') text += chunk.content
              else if (typeof chunk.delta === 'string') text += chunk.delta
              else if (chunk.delta && typeof chunk.delta.text === 'string') text += chunk.delta.text
              else if (chunk.delta && typeof chunk.delta.content === 'string') text += chunk.delta.content
            }
          }
        } else {
          text = await consumeStreamOrValue(streamRes)
        }
        if (text.trim()) {
          return { text: text.trim(), provider, model: visionModel }
        }
        errors.push(`fmt${i + 1}:empty(seen=${seen.join(';')})`)
      }
    } catch (err) {
      errors.push(`fmt${i + 1}:${err?.message || String(err)}`)
    }
  }

  throw new WorkbenchError(
    'VISION_CALL_FAILED',
    `视觉识图调用失败（${provider}/${visionModel}）：${errors.join(' | ')}`,
    502,
  )
}
