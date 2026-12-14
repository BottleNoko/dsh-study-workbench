import { inspectLlmService, invokeHostLlm, invokeHostVisionLlm } from '../core/ai-runner.js'
import { batchCreateCards, createCard, getDueCards, loadAllCards, parseCardsMarkdown, submitCardReview } from '../core/cards-store.js'
import { deleteKbDoc, listKbDocs, readKbDoc, saveKbDoc } from '../core/kb-store.js'
import { computeMasterySummary } from '../core/mastery.js'
import { convertMistakeToCard, createMistake, loadMistakes, renderPrintableMistakesHtml, updateMistakeStatus } from '../core/mistakes-store.js'
import { initProfile, readProfile, updateDeadlines, updateReviewEngine, updateWeeklySchedule } from '../core/profile-store.js'
import { buildAssistantPrompt, getQuizStyleInstruction, getTutorStyleInstruction, resolveTutorStyle } from '../core/prompt-builder.js'
import { assertStrictDate, computeTodaySummary, formatLocalDate } from '../core/schedule.js'
import { getPreferences, readState, recordFocusSession, setOvertimeMode, toggleBlockCheckin, updatePreferences } from '../core/state-store.js'
import { WorkbenchError } from '../core/workspace.js'

export const API_BASE = '/api/zikao-workbench'
const MAX_BODY_BYTES = 1024 * 1024 // 1 MB 请求体上限（解决 P1-15）

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

function ok(data, status = 200) {
  return jsonResponse({ ok: true, data }, status)
}

function fail(err) {
  if (err instanceof WorkbenchError) {
    return jsonResponse(
      { ok: false, error: { code: err.code, message: err.message, details: err.details } },
      err.status,
    )
  }
  return jsonResponse(
    { ok: false, error: { code: 'INTERNAL_ERROR', message: '服务端内部错误' } },
    500,
  )
}

async function readJsonBody(request, maxBytes = MAX_BODY_BYTES) {
  try {
    const text = await request.text()
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new WorkbenchError('PAYLOAD_TOO_LARGE', `请求体超过 ${Math.round(maxBytes / (1024 * 1024))} MB 上限`, 413)
    }
    if (!text.trim()) return {}
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new WorkbenchError('INVALID_JSON', '请求体必须为 JSON 对象', 400)
    }
    return parsed
  } catch (err) {
    if (err instanceof WorkbenchError) throw err
    throw new WorkbenchError('INVALID_JSON', '无法解析 JSON 请求体', 400)
  }
}

function parseOptionalDate(val) {
  if (val === undefined) return formatLocalDate()
  return assertStrictDate(val, 'date')
}

async function requireProfile(root) {
  const profile = await readProfile(root)
  if (!profile) {
    throw new WorkbenchError('PROFILE_NOT_INITIALIZED', '尚未初始化 study-profile.json', 404)
  }
  return profile
}

export async function buildOverviewData(root, todayStr = formatLocalDate()) {
  assertStrictDate(todayStr, 'date')
  const profile = await readProfile(root)
  if (!profile) {
    return { initialized: false, root, profile: null, today: null, warnings: [] }
  }
  const [state, cardBundle, mistakeBundle] = await Promise.all([
    readState(root),
    loadAllCards(root, profile, todayStr),
    loadMistakes(root, profile),
  ])
  const today = computeTodaySummary(profile, state, todayStr)
  const preferences = getPreferences(state)
  const masterySummary = computeMasterySummary(profile, cardBundle.cards, todayStr)
  const masteryByCourse = new Map(masterySummary.coursesMastery.map((m) => [m.courseCode, m]))

  const cardsByCourse = new Map()
  for (const card of cardBundle.cards) {
    const stat = cardsByCourse.get(card.courseCode) || { total: 0, due: 0 }
    stat.total += 1
    if (card.isDue) stat.due += 1
    cardsByCourse.set(card.courseCode, stat)
  }

  const mistakesByCourse = new Map()
  for (const m of mistakeBundle.allItems) {
    if (m.status !== 'mastered' && m.courseCode) {
      mistakesByCourse.set(m.courseCode, (mistakesByCourse.get(m.courseCode) || 0) + 1)
    }
  }

  const dueToday = cardBundle.cards.filter((c) => c.isDue).length

  return {
    initialized: true,
    root,
    profile,
    preferences,
    today,
    masterySummary,
    coursesSummary: profile.courses.map((c) => {
      const st = cardsByCourse.get(c.code) || { total: 0, due: 0 }
      return {
        ...c,
        cardsTotal: st.total,
        dueToday: st.due,
        mistakesPending: mistakesByCourse.get(c.code) || 0,
        mastery: masteryByCourse.get(c.code) || null,
      }
    }),
    reviewSummary: { dueToday, cardsTotal: cardBundle.cards.length },
    mistakesSummary: mistakeBundle.summary,
    warnings: [...cardBundle.warnings, ...mistakeBundle.warnings, ...(masterySummary.warnings || [])],
  }
}

export async function buildDockSummary(root, todayStr = formatLocalDate()) {
  assertStrictDate(todayStr, 'date')
  const profile = await readProfile(root)
  if (!profile) {
    return {
      initialized: false,
      dueToday: 0,
      streakDays: 0,
      mistakesPending: 0,
      focusMinutesToday: 0,
      overtimeMode: false,
      tutorStyle: 'direct',
    }
  }
  const [state, cardBundle, mistakeBundle] = await Promise.all([
    readState(root),
    loadAllCards(root, profile, todayStr),
    loadMistakes(root, profile),
  ])
  const today = computeTodaySummary(profile, state, todayStr)
  const preferences = getPreferences(state)
  return {
    initialized: true,
    dueToday: cardBundle.cards.filter((c) => c.isDue).length,
    streakDays: today.streakDays || 0,
    mistakesPending: mistakeBundle.summary?.pending || 0,
    focusMinutesToday: today.focusMinutes || 0,
    overtimeMode: Boolean(today.overtimeMode),
    tutorStyle: preferences.tutorStyle,
  }
}

export function createRouteHandlers(resolveRoot, ctx = null) {
  return [
    {
      path: `${API_BASE}/overview`,
      methods: ['GET'],
      handler: async (request) => {
        const root = resolveRoot()
        const url = new URL(request.url, 'http://localhost')
        const dateParam = url.searchParams.get('date')
        const todayStr = dateParam !== null ? assertStrictDate(dateParam, 'date') : formatLocalDate()
        return ok(await buildOverviewData(root, todayStr))
      },
    },
    {
      path: `${API_BASE}/dock-summary`,
      methods: ['GET'],
      handler: async (request) => {
        const root = resolveRoot()
        const url = new URL(request.url, 'http://localhost')
        const dateParam = url.searchParams.get('date')
        const todayStr = dateParam !== null ? assertStrictDate(dateParam, 'date') : formatLocalDate()
        return ok(await buildDockSummary(root, todayStr))
      },
    },
    {
      path: `${API_BASE}/preferences`,
      methods: ['PUT'],
      handler: async (request) => {
        const root = resolveRoot()
        await requireProfile(root)
        const body = await readJsonBody(request)
        const preferences = await updatePreferences(root, body)
        return ok({ preferences })
      },
    },
    {
      path: `${API_BASE}/profile/init`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const body = await readJsonBody(request)
        if (body.force !== undefined && typeof body.force !== 'boolean') {
          throw new WorkbenchError('INVALID_INPUT', 'force 必须为布尔值', 400)
        }
        const profile = await initProfile(root, {
          templateId: body.templateId,
          profile: body.profile,
          force: body.force,
        })
        return ok({ profile }, 201)
      },
    },
    {
      path: `${API_BASE}/profile/deadlines`,
      methods: ['PUT'],
      handler: async (request) => {
        const root = resolveRoot()
        const body = await readJsonBody(request)
        const profile = await updateDeadlines(root, body.deadlines)
        return ok({ deadlines: profile.deadlines })
      },
    },
    {
      path: `${API_BASE}/profile/schedule`,
      methods: ['PUT'],
      handler: async (request) => {
        const root = resolveRoot()
        const body = await readJsonBody(request)
        const profile = await updateWeeklySchedule(root, body.weeklySchedule)
        return ok({ weeklySchedule: profile.weeklySchedule })
      },
    },
    {
      path: `${API_BASE}/profile/review-engine`,
      methods: ['PUT'],
      handler: async (request) => {
        const root = resolveRoot()
        const body = await readJsonBody(request)
        const profile = await updateReviewEngine(root, body.reviewEngine)
        return ok({ reviewEngine: profile.reviewEngine })
      },
    },
    {
      path: `${API_BASE}/today/overtime`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const body = await readJsonBody(request)
        const dateStr = parseOptionalDate(body.date)
        const result = await setOvertimeMode(root, dateStr, body.enabled)
        return ok(result)
      },
    },
    {
      path: `${API_BASE}/today/checkin`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const body = await readJsonBody(request)
        const dateStr = parseOptionalDate(body.date)
        const result = await toggleBlockCheckin(root, dateStr, body.blockId, body.done)
        return ok(result)
      },
    },
    {
      path: `${API_BASE}/today/focus`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const body = await readJsonBody(request)
        const dateStr = parseOptionalDate(body.date)
        const result = await recordFocusSession(root, dateStr, {
          courseCode: body.courseCode,
          mode: body.mode,
          minutes: body.minutes,
          note: body.note,
        })
        return ok(result, 201)
      },
    },
    {
      path: `${API_BASE}/cards/due`,
      methods: ['GET'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const url = new URL(request.url, 'http://localhost')
        const course = url.searchParams.get('course') || ''
        const tag = url.searchParams.get('tag') || ''
        const includeAllParam = url.searchParams.get('includeAll')
        if (includeAllParam !== null && includeAllParam !== 'true' && includeAllParam !== 'false') {
          throw new WorkbenchError('INVALID_INPUT', 'includeAll 必须为 true 或 false', 400)
        }
        const includeAll = includeAllParam === 'true'
        const limitRaw = url.searchParams.get('limit')
        let limit = 50
        if (limitRaw !== null && limitRaw !== '') {
          if (!/^\d+$/.test(limitRaw)) {
            throw new WorkbenchError('INVALID_INPUT', 'limit 必须为 1..200 的正整数', 400)
          }
          limit = Number(limitRaw)
          if (limit < 1 || limit > 200) {
            throw new WorkbenchError('INVALID_INPUT', 'limit 必须为 1..200 的正整数', 400)
          }
        }
        const dateParam = url.searchParams.get('date')
        const todayStr = dateParam !== null ? assertStrictDate(dateParam, 'date') : formatLocalDate()
        const data = await getDueCards(root, profile, { course, tag, includeAll, limit, todayStr })
        return ok(data)
      },
    },
    {
      path: `${API_BASE}/cards/review`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request)
        const todayStr = parseOptionalDate(body.date)
        const result = await submitCardReview(root, profile, body.cardId, body.quality, todayStr)
        return ok(result)
      },
    },
    {
      path: `${API_BASE}/cards/create`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request)
        const card = await createCard(root, profile, body)
        return ok({ card }, 201)
      },
    },
    {
      path: `${API_BASE}/cards/batch-create`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request)
        const result = await batchCreateCards(root, profile, body)
        return ok(result, 201)
      },
    },
    {
      path: `${API_BASE}/mistakes`,
      methods: ['GET'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const url = new URL(request.url, 'http://localhost')
        const course = url.searchParams.get('course') || ''
        const status = url.searchParams.get('status') || ''
        const questionType = url.searchParams.get('questionType') || ''
        const q = url.searchParams.get('q') || ''
        const { items, summary, warnings } = await loadMistakes(root, profile, { course, status, questionType, q })
        return ok({ items, summary, warnings })
      },
    },
    {
      path: `${API_BASE}/mistakes/export`,
      methods: ['GET'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const url = new URL(request.url, 'http://localhost')
        const course = url.searchParams.get('course') || ''
        const status = url.searchParams.get('status') || ''
        const questionType = url.searchParams.get('questionType') || ''
        const q = url.searchParams.get('q') || ''
        const mode = url.searchParams.get('mode') === 'practice' ? 'practice' : 'review'
        const { items } = await loadMistakes(root, profile, { course, status, questionType, q })
        const html = renderPrintableMistakesHtml({
          profileTitle: profile.title,
          items,
          mode,
        })
        return new Response(html, {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        })
      },
    },
    {
      path: `${API_BASE}/mistakes/create`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request)
        const mistake = await createMistake(root, profile, body)
        return ok({ mistake }, 201)
      },
    },
    {
      path: `${API_BASE}/mistakes/status`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request)
        const incrementReview = body.incrementReview === undefined ? false : body.incrementReview
        const updated = await updateMistakeStatus(root, profile, body.mistakeId, body.status, incrementReview)
        return ok(updated)
      },
    },
    {
      path: `${API_BASE}/mistakes/to-card`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request)
        const result = await convertMistakeToCard(root, profile, body)
        return ok(result, 201)
      },
    },
    {
      path: `${API_BASE}/prompts/build`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request)
        const todayStr = parseOptionalDate(body.date)
        const [state, cardBundle, mistakeBundle] = await Promise.all([
          readState(root),
          loadAllCards(root, profile, todayStr),
          loadMistakes(root, profile),
        ])
        const today = computeTodaySummary(profile, state, todayStr)
        const dueCount = cardBundle.cards.filter((c) => c.isDue).length
        const pendingMistakes = mistakeBundle.allItems.filter((m) => m.status === 'pending')
        let targetMistake = null
        if (body.action === 'variant_question') {
          const mid = typeof body.mistakeId === 'string' ? body.mistakeId.trim() : ''
          targetMistake = mistakeBundle.allItems.find((m) => m.mistakeId === mid) || null
          if (!targetMistake) {
            throw new WorkbenchError('MISTAKE_NOT_FOUND', `未找到错题: ${mid}`, 404)
          }
        }
        const tutorStyle = body.tutorStyle !== undefined
          ? resolveTutorStyle(body.tutorStyle, { strict: true })
          : getPreferences(state).tutorStyle
        const prompt = buildAssistantPrompt({
          action: body.action,
          profile,
          today,
          dueCount,
          pendingMistakes,
          courseCode: typeof body.courseCode === 'string' ? body.courseCode : '',
          mistake: targetMistake,
          sourceText: typeof body.sourceText === 'string' ? body.sourceText : '',
          tutorStyle,
        })
        return ok({ action: body.action, tutorStyle, prompt })
      },
    },
    {
      path: `${API_BASE}/ai/status`,
      methods: ['GET'],
      handler: async () => {
        const info = await inspectLlmService(ctx)
        return ok(info)
      },
    },
    {
      path: `${API_BASE}/ai/split-cards`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request)
        const courseCode = typeof body.courseCode === 'string' ? body.courseCode.trim() : ''
        const defaultTag = typeof body.defaultTag === 'string' && body.defaultTag.trim() ? body.defaultTag.trim() : 'AI拆卡'
        const sourceText = typeof body.sourceText === 'string' ? body.sourceText.trim() : ''
        const autoImport = body.autoImport !== false
        if (!courseCode) throw new WorkbenchError('INVALID_INPUT', '请选择科目', 400)
        if (!sourceText || sourceText.length > 20000) {
          throw new WorkbenchError('INVALID_INPUT', '请粘贴 1..20000 字的教材或考纲原文', 400)
        }
        const today = computeTodaySummary(profile, await readState(root), formatLocalDate())
        const userPrompt = buildAssistantPrompt({
          action: 'split_to_cards',
          profile,
          today,
          courseCode,
          sourceText,
        })
        const llmRes = await invokeHostLlm(ctx, {
          systemPrompt: '你是专业的中国自考学习助教。严格按 `## 标签` + `Q: ...` + `A: ...` 输出原子化单考点背诵卡，不输出多余寒暄。',
          userPrompt,
        })
        const cleaned = llmRes.text.replace(/^```(?:markdown)?\s*/i, '').replace(/\s*```$/i, '').trim()
        if (!autoImport) {
          const previewCards = parseCardsMarkdown(`## ${defaultTag}\n${cleaned}`, courseCode)
          return ok({ rawText: cleaned, previewCards, model: llmRes.model })
        }
        const imported = await batchCreateCards(root, profile, { courseCode, defaultTag, rawText: cleaned })
        return ok({ ...imported, rawText: cleaned, model: llmRes.model }, 201)
      },
    },
    {
      path: `${API_BASE}/ai/variant-question`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request)
        const mistakeId = typeof body.mistakeId === 'string' ? body.mistakeId.trim() : ''
        if (!mistakeId) throw new WorkbenchError('INVALID_INPUT', 'mistakeId 不能为空', 400)
        const [state, mistakeBundle] = await Promise.all([readState(root), loadMistakes(root, profile)])
        const targetMistake = mistakeBundle.allItems.find((m) => m.mistakeId === mistakeId)
        if (!targetMistake) throw new WorkbenchError('MISTAKE_NOT_FOUND', `未找到错题: ${mistakeId}`, 404)
        const userPrompt = [
          `请针对下面这道自考历史错题，命制 2 道高质量的同类变式题（同考点或同易混维度，换题干角度或换干扰项，避免学生死记原题选项）：`,
          `- 课程与题型：${targetMistake.course} · ${targetMistake.questionType}`,
          `- 考点：${targetMistake.topic}`,
          targetMistake.originalQuestion ? `- 原始题目：\n${targetMistake.originalQuestion}` : '',
          `- 上次错答：${targetMistake.myAnswer}`,
          `- 正确采分点：${targetMistake.standardAnswer}`,
          `- 失分原因：${targetMistake.reason}`,
          '',
          '请严格只输出一个 JSON 对象，不要输出任何前言、使用说明或 Markdown 以外的多余文字，格式如下：',
          '{',
          '  "items": [',
          '    {',
          '      "title": "变式题 1（标注题型与考查角度）",',
          '      "question": "完整题干与 A/B/C/D 选项（多行用 \\n）",',
          '      "answer": "标准答案（如：ABCD 或核心采分点）",',
          '      "explanation": "逐项解析与防坑提醒"',
          '    }',
          '  ]',
          '}',
        ].filter((line) => line !== null).join('\n')

        const llmRes = await invokeHostLlm(ctx, {
          systemPrompt: '你是专业的中国自考出题老师。严格只输出合法 JSON 对象，不输出任何寒暄或使用方式说明。',
          userPrompt,
          maxTokens: 2500,
        })

        let items = []
        const raw = llmRes.text.trim()
        const jsonMatch = raw.match(/\{[\s\S]*\}/)
        if (jsonMatch) {
          try {
            const parsed = JSON.parse(jsonMatch[0])
            if (Array.isArray(parsed.items)) {
              items = parsed.items
                .filter((it) => it && typeof it.question === 'string' && it.question.trim())
                .map((it, idx) => ({
                  title: String(it.title || `变式题 ${idx + 1}`).trim(),
                  question: String(it.question).trim(),
                  answer: String(it.answer || '').trim(),
                  explanation: String(it.explanation || '').trim(),
                }))
            }
          } catch {
            // fallback below
          }
        }

        if (items.length === 0) {
          items = [{ title: '同类变式练习', question: raw, answer: '', explanation: '' }]
        }

        return ok({
          mistakeId,
          items,
          model: llmRes.model,
        })
      },
    },
    {
      path: `${API_BASE}/kb/docs`,
      methods: ['GET'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const url = new URL(request.url, 'http://localhost')
        const course = url.searchParams.get('course') || ''
        const docType = url.searchParams.get('docType') || ''
        const q = url.searchParams.get('q') || ''
        const data = await listKbDocs(root, profile, { course, docType, q })
        return ok(data)
      },
    },
    {
      path: `${API_BASE}/kb/doc`,
      methods: ['GET'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const url = new URL(request.url, 'http://localhost')
        const docId = url.searchParams.get('docId') || ''
        const doc = await readKbDoc(root, profile, docId)
        return ok({ doc })
      },
    },
    {
      path: `${API_BASE}/kb/save`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request, 2 * 1024 * 1024)
        const doc = await saveKbDoc(root, profile, body)
        return ok({ doc }, 201)
      },
    },
    {
      path: `${API_BASE}/kb/delete`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request)
        const res = await deleteKbDoc(root, profile, body.docId)
        return ok(res)
      },
    },
    {
      path: `${API_BASE}/kb/ocr-import`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        // 多张书页照片上限 16 MB
        const body = await readJsonBody(request, 16 * 1024 * 1024)
        const courseCode = typeof body.courseCode === 'string' ? body.courseCode.trim() : ''
        const title = typeof body.title === 'string' ? body.title.trim() : ''
        const images = Array.isArray(body.images) ? body.images : []
        const sourceType = body.sourceType === 'pdf' ? 'pdf' : 'image'
        if (!title) throw new WorkbenchError('INVALID_INPUT', '请填写章节或资料标题', 400)
        if (images.length === 0 || images.length > 8) {
          throw new WorkbenchError('INVALID_INPUT', '请上传 1..8 张书页照片或扫描页图', 400)
        }

        const llmRes = await invokeHostVisionLlm(ctx, {
          images,
          systemPrompt: '你是专业的教材文字识别与知识整理助手。请忠实提取图片中的教材文字，输出结构清晰的中文 Markdown，保留标题层级、核心概念加粗、列表与表格；去除无意义的页眉页码和水印；不要编造图片中不存在的内容，不要输出多余寒暄。',
          userPrompt: `请按页码顺序完整识别这 ${images.length} 张教材/讲义图片中的正文内容，整理为一份干净的 Markdown 学习资料（标题：${title}）。`,
          maxTokens: 4000,
        })

        const cleaned = llmRes.text.replace(/^```(?:markdown)?\s*/i, '').replace(/\s*```$/i, '').trim()
        const doc = await saveKbDoc(root, profile, {
          courseCode,
          title,
          content: cleaned,
          sourceType,
          docType: body.docType || 'auto',
          tags: [sourceType === 'pdf' ? '扫描PDF识图' : '拍照识图'],
        })
        return ok({ doc, model: llmRes.model }, 201)
      },
    },
    {
      path: `${API_BASE}/kb/refine-and-save`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request, 2 * 1024 * 1024)
        const courseCode = typeof body.courseCode === 'string' ? body.courseCode.trim() : ''
        const title = typeof body.title === 'string' ? body.title.trim() : ''
        const rawText = typeof body.rawText === 'string' ? body.rawText.trim() : ''
        const sourceType = ['image', 'pdf', 'text'].includes(body.sourceType) ? body.sourceType : 'image'
        const useAiRefine = body.useAiRefine !== false

        if (!title) throw new WorkbenchError('INVALID_INPUT', '请填写章节或资料标题', 400)
        if (!rawText || rawText.length > 200_000) {
          throw new WorkbenchError('INVALID_INPUT', '识别文本不能为空且不超过 200,000 字', 400)
        }

        let finalContent = rawText
        let refined = false
        let model = ''
        if (useAiRefine) {
          try {
            const llmRes = await invokeHostLlm(ctx, {
              systemPrompt: '你是专业的教材文字校对与知识整理助手。下面是一段由 OCR 从书页照片或扫描 PDF 提取的原始文字，可能包含少量错别字、断行错乱或页眉页码。请忠实原文进行错字校正、段落合并与 Markdown 结构排版（保留标题层级、加粗核心术语），绝不编造原文没有的内容，不要输出多余寒暄。',
              userPrompt: `请校对并整理这份教材资料（标题：${title}）：\n\n${rawText.slice(0, 16000)}`,
              maxTokens: 4000,
            })
            finalContent = llmRes.text.replace(/^```(?:markdown)?\s*/i, '').replace(/\s*```$/i, '').trim()
            refined = true
            model = llmRes.model
          } catch {
            // AI 校对不可用时优雅保留原始 OCR 文本入库，绝不丢数据
          }
        }

        const doc = await saveKbDoc(root, profile, {
          courseCode,
          title,
          content: finalContent,
          sourceType,
          docType: body.docType || 'auto',
          tags: [sourceType === 'pdf' ? '扫描PDF' : sourceType === 'image' ? '拍照OCR' : '文本导入'],
        })
        return ok({ doc, refined, model }, 201)
      },
    },
    {
      path: `${API_BASE}/kb/ai-action`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request)
        const doc = await readKbDoc(root, profile, body.docId)
        const action = body.action
        const excerpt = doc.content.slice(0, 14000)
        const state = await readState(root)
        const tutorStyle = body.tutorStyle !== undefined
          ? resolveTutorStyle(body.tutorStyle, { strict: true })
          : getPreferences(state).tutorStyle
        const styleInstruction = getTutorStyleInstruction(tutorStyle)
        const quizStyleInstruction = getQuizStyleInstruction(tutorStyle)

        if (action === 'outline' || action === 'summarize') {
          const llmRes = await invokeHostLlm(ctx, {
            systemPrompt: `你是专业的考试辅导老师。请严格依据用户提供的本地教材原文，提炼结构化的考纲框架、核心采分点关键词与易混坑点，不要脱离原文编造。${styleInstruction}`,
            userPrompt: `请基于以下教材资料《${doc.title}》，按「①一句话主干框架 ②分条核心采分点（加粗关键词） ③高频易混点与防坑提醒」输出精炼总结：\n\n${excerpt}`,
          })
          return ok({ action, docId: doc.docId, tutorStyle, summary: llmRes.text, model: llmRes.model })
        }

        if (action === 'split_cards') {
          if (!doc.courseCode) {
            throw new WorkbenchError('INVALID_INPUT', '该资料未绑定科目代码，无法直接写入背诵卡', 400)
          }
          const today = computeTodaySummary(profile, await readState(root), formatLocalDate())
          const userPrompt = buildAssistantPrompt({
            action: 'split_to_cards',
            profile,
            today,
            courseCode: doc.courseCode,
            sourceText: excerpt,
          })
          const llmRes = await invokeHostLlm(ctx, {
            systemPrompt: '你是专业的备考助教。严格按 `## 标签` + `Q: ...` + `A: ...` 输出一卡只问一个知识点的原子背诵卡，不输出多余寒暄。',
            userPrompt,
          })
          const cleaned = llmRes.text.replace(/^```(?:markdown)?\s*/i, '').replace(/\s*```$/i, '').trim()
          const imported = await batchCreateCards(root, profile, {
            courseCode: doc.courseCode,
            defaultTag: doc.title,
            rawText: cleaned,
          })
          return ok({ action, docId: doc.docId, ...imported, model: llmRes.model }, 201)
        }

        if (action === 'quiz') {
          const llmRes = await invokeHostLlm(ctx, {
            systemPrompt: `你是专业的考试命题老师。严格依据提供的教材原文出 3 道练习题（例如 2 道选择 + 1 道简答/名解），严格只输出合法 JSON 对象，不输出任何寒暄。${quizStyleInstruction}`,
            userPrompt: [
              `请严格依据下面这份教材资料《${doc.title}》，命制 3 道高质量自测题（不要脱离原文编造）：`,
              excerpt,
              '',
              '严格只输出如下 JSON 格式：',
              '{"items":[{"title":"第 1 题（题型）","question":"完整题干与选项（换行用 \\n）","answer":"标准答案","explanation":"依据原文的采分点解析"}]}',
            ].join('\n'),
            maxTokens: 2500,
          })
          let items = []
          const match = llmRes.text.match(/\{[\s\S]*\}/)
          if (match) {
            try {
              const parsed = JSON.parse(match[0])
              if (Array.isArray(parsed.items)) {
                items = parsed.items
                  .filter((it) => it && typeof it.question === 'string' && it.question.trim() && typeof it.answer === 'string' && it.answer.trim())
                  .map((it, idx) => ({
                    title: String(it.title || `自测题 ${idx + 1}`).trim(),
                    question: String(it.question).trim(),
                    answer: String(it.answer).trim(),
                    explanation: String(it.explanation || '').trim(),
                  }))
              }
            } catch {
              // handled below
            }
          }
          if (items.length === 0) {
            throw new WorkbenchError('AI_PARSE_FAILED', 'AI 未返回合法的结构化自测题 JSON，请重试', 502)
          }
          return ok({ action, docId: doc.docId, tutorStyle, items, model: llmRes.model })
        }

        throw new WorkbenchError('INVALID_ACTION', `不支持的知识库 AI 动作: ${action}`, 400)
      },
    },
  ]
}

export function registerWorkbenchRoutes(ctx, resolveRoot) {
  const routes = createRouteHandlers(resolveRoot, ctx)
  const disposers = routes.map((route) =>
    ctx.connection.fetch.register({
      path: route.path,
      methods: route.methods,
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          return await route.handler(request)
        } catch (err) {
          return fail(err)
        }
      },
    }),
  )
  return () => {
    for (const dispose of disposers) {
      if (typeof dispose === 'function') void dispose()
    }
  }
}
