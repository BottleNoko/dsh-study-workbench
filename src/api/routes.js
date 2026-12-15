import * as lessons from '../core/lessons-store.js'
import { inspectLlmService, invokeHostLlm, invokeHostVisionLlm } from '../core/ai-runner.js'
import { buildAiDiagnosePrompt, computeAnalyticsSummary } from '../core/analytics.js'
import { withFileLock } from '../core/atomic-fs.js'
import { batchCreateCards, createCard, deleteCard, getDueCards, loadAllCards, parseCardsMarkdown, submitCardReview, updateCard } from '../core/cards-store.js'
import {
  buildExamPaperParsePrompt,
  buildQuizPaperFromExamPaper,
  deleteExamPaper,
  getExamPaper,
  listExamPapers,
  MAX_EXAM_PAPER_ITEMS,
  parseAiExamPaperDraft,
  saveExamPaper,
} from '../core/exam-papers.js'
import { deleteKbDoc, listKbDocs, readKbDoc, saveKbDoc } from '../core/kb-store.js'
import { computeMasterySummary } from '../core/mastery.js'
import { batchCreateMistakesDedup, convertMistakeToCard, createMistake, deleteMistake, loadMistakes, renderPrintableMistakesHtml, updateMistake, updateMistakeStatus } from '../core/mistakes-store.js'
import {
  buildAiProfilePrompt,
  initProfile,
  listTemplates,
  parseAiProfileDraft,
  readProfile,
  requireProfile,
  updateDeadlines,
  updateProfileCourses,
  updateProfileMeta,
  updateReviewEngine,
  updateWeeklySchedule,
} from '../core/profile-store.js'
import { buildAssistantPrompt, getQuizStyleInstruction, getTutorStyleInstruction, resolveTutorStyle } from '../core/prompt-builder.js'
import {
  appendQuizHistory,
  buildAiQuizPrompts,
  buildMistakePayloadFromQuizItem,
  buildSubjectiveGradePrompt,
  DEFAULT_QUESTION_SCORE,
  generateLocalQuiz,
  gradeObjectiveAnswer,
  parseAiQuizJson,
  parseSubjectiveGradeJson,
  QUESTION_TYPES,
  QUIZ_HISTORY_REL_PATH,
  QUIZ_PRESETS,
  QUIZ_SOURCES,
  readQuizHistory,
  renderPrintableQuizHtml,
  roundHalfScore,
  updateQuizSessionImportedCount,
} from '../core/quiz-engine.js'
import { assertStrictDate, computeTodaySummary, formatLocalDate } from '../core/schedule.js'
import { getPreferences, readState, recordFocusSession, setOvertimeMode, toggleBlockCheckin, updatePreferences } from '../core/state-store.js'
import { normalizeTtsConfig, synthesizeExternalSpeech } from '../core/tts-proxy.js'
import { resolveSafePath, WorkbenchError } from '../core/workspace.js'

export const API_BASE = '/api/study-workbench'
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

export async function buildOverviewData(root, todayStr = formatLocalDate()) {
  assertStrictDate(todayStr, 'date')
  const profile = await readProfile(root)
  if (!profile) {
    return { initialized: false, root, profile: null, today: null, warnings: [] }
  }
  const extraWarnings = []
  const [state, cardBundle, mistakeBundle, kbBundle, lessonsBundle, quizDoc] = await Promise.all([
    readState(root),
    loadAllCards(root, profile, todayStr),
    loadMistakes(root, profile),
    listKbDocs(root, profile).catch((err) => {
      extraWarnings.push(`学习资料索引读取失败：${err.message}`)
      return { items: [], warnings: [] }
    }),
    lessons.listLessons(root).catch((err) => {
      extraWarnings.push(`微课列表读取失败：${err.message}`)
      return { items: [], warnings: [] }
    }),
    readQuizHistory(root).catch((err) => {
      extraWarnings.push(`测验历史读取失败（.workbench/quiz-history.json 可能已损坏）：${err.message}`)
      return { sessions: [] }
    }),
  ])
  const kbItems = Array.isArray(kbBundle?.items) ? kbBundle.items : []
  const lessonItems = Array.isArray(lessonsBundle?.items) ? lessonsBundle.items : []
  const quizSessions = Array.isArray(quizDoc?.sessions) ? quizDoc.sessions : []
  const completedLessonUnits = lessonItems.reduce((sum, l) => sum + Number(l.completedUnits || 0), 0)
  const latestQuiz = quizSessions[0] || null
  // P1-06: 优先读取 accuracyPct（保留 0 分有效值），兼容旧字段 earnedScore/totalScore
  const latestQuizPct = latestQuiz
    ? (typeof latestQuiz.accuracyPct === 'number' && Number.isFinite(latestQuiz.accuracyPct)
        ? Math.round(latestQuiz.accuracyPct)
        : Number(latestQuiz.totalScore) > 0
          ? Math.round((Number(latestQuiz.earnedScore || 0) / Number(latestQuiz.totalScore)) * 100)
          : null)
    : null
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
    if (m.status === 'pending' && m.courseCode) {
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
    onboardingProgress: {
      kbDocsCount: kbItems.length,
      lessonsCount: lessonItems.length,
      completedLessonUnits,
      cardsTotal: cardBundle.cards.length,
      studiedCards: masterySummary.overall?.studiedCards ?? 0,
      quizCount: quizSessions.length,
      latestQuizPct,
    },
    warnings: [...cardBundle.warnings, ...mistakeBundle.warnings, ...(masterySummary.warnings || []), ...extraWarnings],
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
      openWorkbenchOnStart: false,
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
    openWorkbenchOnStart: preferences.openWorkbenchOnStart,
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
      path: `${API_BASE}/profile/templates`,
      methods: ['GET'],
      handler: async () => {
        const items = await listTemplates()
        return ok({ items })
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
          customize: body.customize,
          force: body.force,
        })
        return ok({ profile }, 201)
      },
    },
    {
      path: `${API_BASE}/profile/meta`,
      methods: ['PUT'],
      handler: async (request) => {
        const root = resolveRoot()
        const body = await readJsonBody(request)
        const profile = await updateProfileMeta(root, body)
        return ok({ profile })
      },
    },
    {
      path: `${API_BASE}/profile/courses`,
      methods: ['PUT'],
      handler: async (request) => {
        const root = resolveRoot()
        const body = await readJsonBody(request)
        const expectedUpdatedAt = typeof body.expectedUpdatedAt === 'string' && body.expectedUpdatedAt.trim() ? body.expectedUpdatedAt.trim() : null
        const profile = await updateProfileCourses(root, body.courses, expectedUpdatedAt)
        return ok({ profile })
      },
    },
    {
      path: `${API_BASE}/profile/ai-generate`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const body = await readJsonBody(request)
        const todayStr = parseOptionalDate(body.date)
        const built = buildAiProfilePrompt({
          goalText: body.goalText,
          examDate: typeof body.examDate === 'string' ? body.examDate.trim() : '',
          dailyMinutes: body.dailyMinutes === undefined ? 90 : body.dailyMinutes,
          todayStr,
        })
        const llmRes = await invokeHostLlm(ctx, {
          systemPrompt: built.systemPrompt,
          userPrompt: built.userPrompt,
          maxTokens: 3200,
        })
        const draftProfile = parseAiProfileDraft(llmRes.text, root, todayStr)
        return ok({ draftProfile, model: llmRes.model })
      },
    },
    {
      path: `${API_BASE}/analytics`,
      methods: ['GET'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const url = new URL(request.url, 'http://localhost')
        const dateParam = url.searchParams.get('date')
        const todayStr = dateParam !== null ? assertStrictDate(dateParam, 'date') : formatLocalDate()
        const daysRaw = url.searchParams.get('days')
        let days = 90
        if (daysRaw !== null && daysRaw !== '') {
          if (!/^\d+$/.test(daysRaw)) {
            throw new WorkbenchError('INVALID_INPUT', 'days 必须为 30..180 的整数', 400)
          }
          days = Number(daysRaw)
        }
        const courseCode = url.searchParams.get('course') || ''
        const [state, mistakeBundle, quizHist] = await Promise.all([
          readState(root),
          loadMistakes(root, profile),
          readQuizHistory(root),
        ])
        const data = computeAnalyticsSummary({
          profile,
          state,
          mistakes: mistakeBundle.allItems,
          quizHistory: quizHist.sessions,
          todayStr,
          days,
          courseCode,
        })
        return ok(data)
      },
    },
    {
      path: `${API_BASE}/analytics/ai-diagnose`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request)
        const todayStr = parseOptionalDate(body.date)
        const days = body.days === undefined ? 90 : body.days
        if (typeof days !== 'number' || !Number.isInteger(days) || days < 30 || days > 180) {
          throw new WorkbenchError('INVALID_INPUT', 'days 必须为 30..180 的整数', 400)
        }
        const courseCode = typeof body.courseCode === 'string' ? body.courseCode.trim() : ''
        const [state, cardBundle, mistakeBundle, quizHist] = await Promise.all([
          readState(root),
          loadAllCards(root, profile, todayStr),
          loadMistakes(root, profile),
          readQuizHistory(root),
        ])
        const tutorStyle = body.tutorStyle !== undefined
          ? resolveTutorStyle(body.tutorStyle, { strict: true })
          : getPreferences(state).tutorStyle
        const analytics = computeAnalyticsSummary({
          profile,
          state,
          mistakes: mistakeBundle.allItems,
          quizHistory: quizHist.sessions,
          todayStr,
          days,
          courseCode,
        })
        const masterySummary = computeMasterySummary(profile, cardBundle.cards, todayStr)
        const built = buildAiDiagnosePrompt({ profile, analytics, masterySummary, tutorStyle })
        const llmRes = await invokeHostLlm(ctx, {
          systemPrompt: built.systemPrompt,
          userPrompt: built.userPrompt,
          maxTokens: 2000,
        })
        return ok({ diagnosis: llmRes.text, tutorStyle, model: llmRes.model })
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
          systemPrompt: '你是专业的学习助教。严格按 `## 标签` + `Q: ...` + `A: ...` 输出原子化单考点背诵卡，不输出多余寒暄。',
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
          `请针对下面这道历史错题，命制 2 道高质量的同类变式题（同考点或同易混维度，换题干角度或换干扰项，避免学生死记原题选项）：`,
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
          systemPrompt: '你是专业的备考命题助教。严格只输出合法 JSON 对象，不输出任何寒暄或使用方式说明。',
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
    {
      path: `${API_BASE}/quiz/generate`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request)
        const source = typeof body.source === 'string' ? body.source.trim() : ''
        if (!QUIZ_SOURCES.has(source)) {
          throw new WorkbenchError('INVALID_INPUT', `不支持的组卷来源: ${source}`, 400)
        }
        const todayStr = parseOptionalDate(body.date)

        if (source === 'exam_paper') {
          const examPaperId = typeof body.examPaperId === 'string' ? body.examPaperId.trim() : ''
          const examPaper = await getExamPaper(root, examPaperId)
          const course = (profile.courses || []).find((c) => c.code === examPaper.courseCode) || null
          const paper = buildQuizPaperFromExamPaper(examPaper, course)
          return ok({ paper })
        }

        const courseCode = typeof body.courseCode === 'string' ? body.courseCode.trim() : ''
        const course = (profile.courses || []).find((c) => c.code === courseCode)
        if (!course) {
          throw new WorkbenchError('COURSE_NOT_FOUND', `未找到科目: ${courseCode}`, 404)
        }

        if (source === 'local_cards' || source === 'local_mistakes') {
          const count = body.count === undefined ? 5 : body.count
          if (typeof count !== 'number' || !Number.isInteger(count) || count < 3 || count > 15) {
            throw new WorkbenchError('INVALID_INPUT', '本地抽考题数必须为 3..15 的整数', 400)
          }
          const tag = typeof body.tag === 'string' ? body.tag.trim() : ''
          const [cardBundle, mistakeBundle] = await Promise.all([
            loadAllCards(root, profile, todayStr),
            loadMistakes(root, profile),
          ])
          const paper = generateLocalQuiz({
            source,
            course,
            cards: cardBundle.cards,
            mistakes: mistakeBundle.allItems,
            count,
            tag,
            todayStr,
          })
          return ok({ paper })
        }

        const state = await readState(root)
        const tutorStyle = body.tutorStyle !== undefined
          ? resolveTutorStyle(body.tutorStyle, { strict: true })
          : getPreferences(state).tutorStyle
        const preset = typeof body.preset === 'string' ? body.preset.trim() : 'quick5'

        let kbDoc = null
        if (source === 'ai_kb' || source === 'ai_exam_mimic') {
          kbDoc = await readKbDoc(root, profile, body.docId)
          if (kbDoc.courseCode && kbDoc.courseCode !== course.code) {
            throw new WorkbenchError('COURSE_DOC_MISMATCH', `所选知识库文档属于科目 ${kbDoc.courseCode}，与当前科目 ${course.code} 不匹配`, 400)
          }
          if (source === 'ai_exam_mimic' && kbDoc.docType !== 'exam') {
            throw new WorkbenchError('INVALID_EXAM_DOC', `所选资料《${kbDoc.title}》当前分类不是「真题 / 习题」，请先在本地知识库将其类型修改为「真题 / 习题」`, 400)
          }
        }

        const cardBundle = await loadAllCards(root, profile, todayStr)
        const courseCards = cardBundle.cards.filter((c) => c.courseCode === course.code)
        let weakestTopics = []
        let sampleCards = courseCards
        if (source === 'ai_weakest') {
          const mastery = computeMasterySummary(profile, courseCards, todayStr, { topN: 3 })
          weakestTopics = mastery.weakestTopics
          const weakTags = new Set(weakestTopics.map((t) => t.tag))
          if (weakTags.size > 0) {
            sampleCards = courseCards.filter((c) => weakTags.has(c.tag))
          }
        }

        const focusTopic = typeof body.topic === 'string' ? body.topic.replace(/[\r\n]+/g, ' ').trim().slice(0, 200) : ''
        const presetObj = Object.hasOwn(QUIZ_PRESETS, preset) ? QUIZ_PRESETS[preset] : null
        let items = []
        let paperTitle = ''
        let modelName = ''

        if (presetObj && presetObj.batched) {
          // v1.6.0: 20/28 题仿真大卷自动两阶段分批生成（先客观题，再避开已出考点生成主观题）
          const objCounts = { single: presetObj.counts.single, multiple: presetObj.counts.multiple, term: 0, short: 0 }
          const subjCounts = { single: 0, multiple: 0, term: presetObj.counts.term, short: presetObj.counts.short }
          const builtObj = buildAiQuizPrompts({
            source,
            course,
            preset,
            tutorStyle,
            weakestTopics,
            kbDoc,
            sampleCards,
            countsOverride: objCounts,
            focusTopic,
          })
          const objRes = await invokeHostLlm(ctx, {
            systemPrompt: builtObj.systemPrompt,
            userPrompt: builtObj.userPrompt,
            maxTokens: 5000,
          })
          const objItems = parseAiQuizJson(objRes.text, {
            defaultTag: focusTopic || kbDoc?.title || course.name,
            expectedCounts: objCounts,
            enforceDefaultScores: true,
          })

          const coveredTopics = [...new Set(objItems.map((it) => it.tag).filter(Boolean))]
          const builtSubj = buildAiQuizPrompts({
            source,
            course,
            preset,
            tutorStyle,
            weakestTopics,
            kbDoc,
            sampleCards,
            countsOverride: subjCounts,
            avoidTopics: coveredTopics,
            focusTopic,
          })
          const subjRes = await invokeHostLlm(ctx, {
            systemPrompt: builtSubj.systemPrompt,
            userPrompt: builtSubj.userPrompt,
            maxTokens: 4500,
          })
          const subjItems = parseAiQuizJson(subjRes.text, {
            defaultTag: focusTopic || kbDoc?.title || course.name,
            expectedCounts: subjCounts,
            enforceDefaultScores: true,
          })

          items = [...objItems, ...subjItems].map((it, idx) => ({ ...it, id: `q_${idx + 1}` }))
          paperTitle = builtObj.title
          modelName = objRes.model || subjRes.model || ''
        } else {
          const built = buildAiQuizPrompts({
            source,
            course,
            preset,
            tutorStyle,
            weakestTopics,
            kbDoc,
            sampleCards,
            focusTopic,
          })
          const llmRes = await invokeHostLlm(ctx, {
            systemPrompt: built.systemPrompt,
            userPrompt: built.userPrompt,
            maxTokens: 3500,
          })
          items = parseAiQuizJson(llmRes.text, { defaultTag: focusTopic || kbDoc?.title || course.name, preset: built.preset })
          paperTitle = built.title
          modelName = llmRes.model
        }

        const paper = {
          paperId: `paper_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          title: paperTitle,
          source,
          courseCode: course.code,
          courseName: course.name,
          ...(presetObj?.durationMinutes ? { durationMinutes: presetObj.durationMinutes } : {}),
          createdAt: new Date().toISOString(),
          totalScore: roundHalfScore(items.reduce((sum, it) => sum + it.score, 0)),
          items,
        }
        return ok({ paper, model: modelName, tutorStyle })
      },
    },
    {
      path: `${API_BASE}/quiz/grade-subjective`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request)
        const courseCode = typeof body.courseCode === 'string' ? body.courseCode.trim() : ''
        const course = (profile.courses || []).find((c) => c.code === courseCode)
        if (!course) {
          throw new WorkbenchError('COURSE_NOT_FOUND', `未找到科目: ${courseCode}`, 404)
        }
        if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 30) {
          throw new WorkbenchError('INVALID_INPUT', 'items 必须为 1..30 道主观题数组', 400)
        }
        const seenIds = new Set()
        const items = body.items.map((it) => {
          if (!it || typeof it !== 'object' || typeof it.id !== 'string' || !it.id.trim()) {
            throw new WorkbenchError('INVALID_INPUT', '每道主观题必须包含合法 id', 400)
          }
          const id = it.id.trim()
          if (seenIds.has(id)) {
            throw new WorkbenchError('INVALID_INPUT', `主观题 id 重复: ${id}`, 400)
          }
          seenIds.add(id)
          if (it.type !== undefined && it.type !== 'term' && it.type !== 'short') {
            throw new WorkbenchError('INVALID_INPUT', `主观题 type 必须为 term 或 short: ${id}`, 400)
          }
          if (typeof it.maxScore !== 'number' || !Number.isFinite(it.maxScore) || it.maxScore <= 0 || it.maxScore > 50) {
            throw new WorkbenchError('INVALID_INPUT', `题目 ${id} 的 maxScore 必须为 0..50 的有限正数`, 400)
          }
          return {
            id,
            type: it.type || 'short',
            stem: String(it.stem || '').slice(0, 3000),
            standardAnswer: String(it.standardAnswer || '').slice(0, 3000),
            userAnswer: String(it.userAnswer || '').slice(0, 4000),
            maxScore: roundHalfScore(it.maxScore),
          }
        })
        const state = await readState(root)
        const tutorStyle = body.tutorStyle !== undefined
          ? resolveTutorStyle(body.tutorStyle, { strict: true })
          : getPreferences(state).tutorStyle

        const built = buildSubjectiveGradePrompt({ course, items, tutorStyle })
        const llmRes = await invokeHostLlm(ctx, {
          systemPrompt: built.systemPrompt,
          userPrompt: built.userPrompt,
          maxTokens: 2500,
        })
        const grades = parseSubjectiveGradeJson(llmRes.text, items)
        return ok({ grades, model: llmRes.model, tutorStyle })
      },
    },
    {
      path: `${API_BASE}/quiz/complete`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request, 6 * 1024 * 1024)
        const todayStr = parseOptionalDate(body.date)
        const paper = body.paper
        if (!paper || typeof paper !== 'object' || Array.isArray(paper) || !Array.isArray(paper.items) || paper.items.length === 0 || paper.items.length > MAX_EXAM_PAPER_ITEMS) {
          throw new WorkbenchError('INVALID_INPUT', `paper.items 必须为 1..${MAX_EXAM_PAPER_ITEMS} 题的有效数组`, 400)
        }
        const course = (profile.courses || []).find((c) => c.code === paper.courseCode)
        if (!course) {
          throw new WorkbenchError('COURSE_NOT_FOUND', `未找到科目: ${paper.courseCode}`, 404)
        }
        if (body.answers !== undefined && (!body.answers || typeof body.answers !== 'object' || Array.isArray(body.answers))) {
          throw new WorkbenchError('INVALID_INPUT', 'answers 必须为对象', 400)
        }
        if (body.subjectiveGrades !== undefined && (!body.subjectiveGrades || typeof body.subjectiveGrades !== 'object' || Array.isArray(body.subjectiveGrades))) {
          throw new WorkbenchError('INVALID_INPUT', 'subjectiveGrades 必须为对象', 400)
        }
        if (body.recordFocus !== undefined && typeof body.recordFocus !== 'boolean') {
          throw new WorkbenchError('INVALID_INPUT', 'recordFocus 必须为布尔值', 400)
        }
        if (body.syncCards !== undefined && typeof body.syncCards !== 'boolean') {
          throw new WorkbenchError('INVALID_INPUT', 'syncCards 必须为布尔值', 400)
        }
        if (body.durationSec !== undefined && (typeof body.durationSec !== 'number' || !Number.isInteger(body.durationSec) || body.durationSec < 0 || body.durationSec > 36000)) {
          throw new WorkbenchError('INVALID_INPUT', 'durationSec 必须为 0..36000 的整数', 400)
        }

        const attemptIdRaw = typeof body.attemptId === 'string' && body.attemptId.trim()
          ? body.attemptId.trim()
          : (typeof paper.paperId === 'string' && paper.paperId.trim() ? paper.paperId.trim() : '')
        if (!attemptIdRaw || attemptIdRaw.length > 100) {
          throw new WorkbenchError('INVALID_INPUT', '缺少合法的 attemptId 或 paper.paperId（用于交卷幂等保护）', 400)
        }

        const answers = body.answers || {}
        const subjectiveGrades = body.subjectiveGrades || {}
        const durationSec = body.durationSec ?? 0
        const recordFocus = body.recordFocus === true
        const syncCards = body.syncCards === true

        // 1. 写入前全量预校验（解决 P0-01、P0-02、P1-06）
        const seenItemIds = new Set()
        const seenCardIds = new Set()
        const preGraded = []
        let earnedScore = 0
        let totalScore = 0

        for (let idx = 0; idx < paper.items.length; idx += 1) {
          const item = paper.items[idx]
          if (!item || typeof item !== 'object' || Array.isArray(item)) {
            throw new WorkbenchError('INVALID_INPUT', `第 ${idx + 1} 题对象无效`, 400)
          }
          if (typeof item.id !== 'string' || !item.id.trim()) {
            throw new WorkbenchError('INVALID_INPUT', `第 ${idx + 1} 题缺少合法 id`, 400)
          }
          const itemId = item.id.trim()
          if (seenItemIds.has(itemId)) {
            throw new WorkbenchError('INVALID_INPUT', `试卷存在重复题目 id: ${itemId}`, 400)
          }
          seenItemIds.add(itemId)
          if (!QUESTION_TYPES.has(item.type)) {
            throw new WorkbenchError('INVALID_INPUT', `题目 ${itemId} 包含不支持的题型: ${String(item.type)}`, 400)
          }
          const maxScore = item.score === undefined ? DEFAULT_QUESTION_SCORE[item.type] : Number(item.score)
          if (!Number.isFinite(maxScore) || maxScore <= 0 || maxScore > 50) {
            throw new WorkbenchError('INVALID_INPUT', `题目 ${itemId} 分值无效`, 400)
          }
          const cleanMax = roundHalfScore(maxScore)
          totalScore = roundHalfScore(totalScore + cleanMax)

          if (item.sourceCardId !== undefined && item.sourceCardId !== null && item.sourceCardId !== '') {
            if (paper.source !== 'local_cards') {
              throw new WorkbenchError('INVALID_INPUT', '仅 local_cards 本地抽考卷允许携带 sourceCardId 联动卡片', 400)
            }
            if (typeof item.sourceCardId !== 'string' || !/^[a-f0-9]{16}$/.test(item.sourceCardId)) {
              throw new WorkbenchError('INVALID_INPUT', `题目 ${itemId} 的 sourceCardId 格式无效`, 400)
            }
            if (seenCardIds.has(item.sourceCardId)) {
              throw new WorkbenchError('INVALID_INPUT', `试卷中存在重复的 sourceCardId: ${item.sourceCardId}`, 400)
            }
            seenCardIds.add(item.sourceCardId)
          }

          const rawAns = Object.hasOwn(answers, itemId) ? answers[itemId] : ''
          if (item.type === 'single' || item.type === 'multiple') {
            const objRes = gradeObjectiveAnswer(item.type, rawAns, item.answer, cleanMax)
            earnedScore = roundHalfScore(earnedScore + objRes.earnedScore)
            preGraded.push({
              item,
              graded: {
                id: itemId,
                type: item.type,
                tag: item.tag || '模拟测验',
                passed: objRes.passed,
                earnedScore: objRes.earnedScore,
                maxScore: cleanMax,
                userAnswer: objRes.normUser || '（未作答）',
                standardAnswer: objRes.normStd,
                pendingGrade: false,
                feedback: objRes.passed ? '作答正确' : `正确答案：${objRes.normStd}`,
                reason: objRes.passed ? '' : '客观题选错或漏选',
              },
              syncQuality: objRes.passed ? 4 : 1,
            })
          } else {
            const userAnswerStr = typeof rawAns === 'string' ? rawAns.trim() : ''
            const sg = Object.hasOwn(subjectiveGrades, itemId) ? subjectiveGrades[itemId] : null
            if (!sg || typeof sg !== 'object' || Array.isArray(sg)) {
              throw new WorkbenchError('INCOMPLETE_GRADING', `主观题 ${itemId} 尚未完成自评或 AI 批改，暂不能正式结算`, 400)
            }
            let subEarned = 0
            let subPassed = false
            let subQuality = 1
            if (sg.selfRating === 'good') {
              subEarned = cleanMax
              subPassed = true
              subQuality = 4
            } else if (sg.selfRating === 'partial') {
              subEarned = roundHalfScore(cleanMax / 2)
              subPassed = false
              subQuality = 3
            } else if (sg.selfRating === 'again') {
              subEarned = 0
              subPassed = false
              subQuality = 1
            } else {
              if (typeof sg.passed !== 'boolean' || typeof sg.earnedScore !== 'number' || !Number.isFinite(sg.earnedScore)) {
                throw new WorkbenchError('INVALID_INPUT', `主观题 ${itemId} 的批改成绩无效（需要 selfRating 或严格的 passed + earnedScore）`, 400)
              }
              subEarned = roundHalfScore(Math.max(0, Math.min(cleanMax, sg.earnedScore)))
              subPassed = subEarned >= roundHalfScore(cleanMax * 0.6)
              subQuality = subPassed ? 4 : (subEarned > 0 ? 3 : 1)
            }
            earnedScore = roundHalfScore(earnedScore + subEarned)
            preGraded.push({
              item,
              graded: {
                id: itemId,
                type: item.type,
                tag: item.tag || '模拟测验',
                passed: subPassed,
                earnedScore: subEarned,
                maxScore: cleanMax,
                userAnswer: userAnswerStr || '（未作答）',
                standardAnswer: item.answer,
                pendingGrade: false,
                hitPoints: Array.isArray(sg.hitPoints) ? sg.hitPoints : [],
                missingPoints: Array.isArray(sg.missingPoints) ? sg.missingPoints : [],
                feedback: typeof sg.feedback === 'string' ? sg.feedback : '',
                reason: typeof sg.reason === 'string' && sg.reason.trim() ? sg.reason.trim() : (subPassed ? '' : '主观题漏答核心采分点'),
              },
              syncQuality: subQuality,
            })
          }
        }

        // 校验全部 sourceCardId 均属于当前科目（解决 P0-02）
        if (syncCards && seenCardIds.size > 0) {
          const cardBundle = await loadAllCards(root, profile, todayStr)
          const courseCardSet = new Set(cardBundle.cards.filter((c) => c.courseCode === course.code).map((c) => c.cardId))
          for (const cid of seenCardIds) {
            if (!courseCardSet.has(cid)) {
              throw new WorkbenchError('CARD_COURSE_MISMATCH', `背诵卡 ${cid} 不属于当前科目 ${course.code}，已拒绝同步`, 400)
            }
          }
        }

        // 2. 在独立跨进程互斥锁内执行幂等检查与全部副作用（解决 P0-01，且不与 quiz-history.json 原子写锁重入死锁）
        const historyLockPath = resolveSafePath(root, '.workbench/quiz-complete.lock')
        const completeResult = await withFileLock(historyLockPath, async () => {
          const hist = await readQuizHistory(root)
          if (Object.hasOwn(hist.attempts, attemptIdRaw)) {
            return { ...hist.attempts[attemptIdRaw], idempotent: true }
          }

          const gradedItems = preGraded.map((e) => e.graded)
          const wrongItems = preGraded
            .filter((e) => !e.graded.passed)
            .map((e) => ({
              id: e.graded.id,
              mistakePayload: buildMistakePayloadFromQuizItem(course, e.item, e.graded, todayStr),
            }))

          const warnings = []
          let syncedCardsCount = 0
          if (syncCards && paper.source === 'local_cards') {
            for (const e of preGraded) {
              if (!e.item.sourceCardId) continue
              try {
                await submitCardReview(root, profile, e.item.sourceCardId, e.syncQuality, todayStr)
                syncedCardsCount += 1
              } catch (err) {
                warnings.push(`背诵卡 ${e.item.sourceCardId} 进度同步失败：${err.message}`)
              }
            }
          }

          const state = await readState(root)
          const prefs = getPreferences(state)
          let autoImported = null
          if (prefs.quizWrongImportMode === 'auto' && wrongItems.length > 0) {
            autoImported = await batchCreateMistakesDedup(
              root,
              profile,
              wrongItems.map((wi) => wi.mistakePayload),
            )
          }

          let focusRecorded = false
          if (recordFocus && durationSec >= 60) {
            try {
              await recordFocusSession(root, todayStr, {
                courseCode: course.code,
                mode: 'stopwatch',
                minutes: Math.min(600, Math.max(1, Math.round(durationSec / 60))),
                note: String(paper.title || '模拟测验').slice(0, 200),
              })
              focusRecorded = true
            } catch (err) {
              warnings.push(`专注时长记录失败：${err.message}`)
            }
          }

          const session = {
            sessionId: `quiz_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            attemptId: attemptIdRaw,
            createdAt: new Date().toISOString(),
            date: todayStr,
            courseCode: course.code,
            courseName: course.name,
            source: String(paper.source || 'ai_course'),
            ...(paper.source === 'exam_paper' && typeof paper.sourcePaperId === 'string' && paper.sourcePaperId
              ? { sourcePaperId: paper.sourcePaperId }
              : {}),
            title: String(paper.title || `${course.name} · 模拟测验`).slice(0, 120),
            totalQuestions: paper.items.length,
            earnedScore,
            totalScore,
            accuracyPct: totalScore > 0 ? Math.round((earnedScore / totalScore) * 100) : 0,
            durationSec,
            wrongCount: wrongItems.length,
            importedMistakesCount: autoImported ? autoImported.addedCount : 0,
          }

          const payload = {
            session,
            gradedItems,
            wrongItems,
            syncedCardsCount,
            focusRecorded,
            autoImported,
            warnings,
            quizWrongImportMode: prefs.quizWrongImportMode,
            idempotent: false,
          }

          await appendQuizHistory(root, session, { attemptId: attemptIdRaw, result: payload })
          return payload
        })

        return ok(completeResult, completeResult.idempotent ? 200 : 201)
      },
    },
    {
      path: `${API_BASE}/quiz/import-mistakes`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request, 6 * 1024 * 1024)
        if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > MAX_EXAM_PAPER_ITEMS) {
          throw new WorkbenchError('INVALID_INPUT', `items 必须为 1..${MAX_EXAM_PAPER_ITEMS} 道错题数组`, 400)
        }
        const result = await batchCreateMistakesDedup(root, profile, body.items)
        if (typeof body.sessionId === 'string' && body.sessionId.trim() && result.addedCount > 0) {
          await updateQuizSessionImportedCount(root, body.sessionId.trim(), result.addedCount)
        }
        return ok(result, 201)
      },
    },
    {
      path: `${API_BASE}/quiz/history`,
      methods: ['GET'],
      handler: async () => {
        const root = resolveRoot()
        await requireProfile(root)
        const hist = await readQuizHistory(root)
        return ok({ items: hist.sessions })
      },
    },
    {
      path: `${API_BASE}/quiz/export`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request, 6 * 1024 * 1024)
        const mode = body.mode === 'answer' ? 'answer' : 'paper'
        const gradedMap = {}
        if (Array.isArray(body.gradedItems)) {
          for (const g of body.gradedItems) {
            if (!g || typeof g !== 'object' || typeof g.id !== 'string' || !g.id.trim()) {
              throw new WorkbenchError('INVALID_INPUT', 'gradedItems 每项必须包含合法 id', 400)
            }
            if (typeof g.passed !== 'boolean' || typeof g.earnedScore !== 'number' || !Number.isFinite(g.earnedScore) || typeof g.maxScore !== 'number' || !Number.isFinite(g.maxScore)) {
              throw new WorkbenchError('INVALID_INPUT', `gradedItems[${g.id}] 分数或 passed 字段无效`, 400)
            }
            gradedMap[g.id] = {
              id: g.id,
              passed: g.passed,
              earnedScore: roundHalfScore(Math.max(0, Math.min(50, g.earnedScore))),
              maxScore: roundHalfScore(Math.max(0.5, Math.min(50, g.maxScore))),
            }
          }
        }
        const html = renderPrintableQuizHtml({
          profileTitle: profile.title,
          paper: body.paper,
          answers: body.answers || {},
          gradedMap,
          mode,
        })
        return new Response(html, {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        })
      },
    },
    {
      path: API_BASE + '/lessons',
      methods: ['GET'],
      handler: async request => {
        const root = resolveRoot()
        await requireProfile(root)
        const courseCode = new URL(request.url, 'http://localhost').searchParams.get('course')
        return ok(await lessons.listLessons(root, { courseCode }))
      },
    },
    {
      path: API_BASE + '/lessons/detail',
      methods: ['GET'],
      handler: async request => {
        const root = resolveRoot()
        await requireProfile(root)
        return ok({ lesson: await lessons.getLesson(root, new URL(request.url, 'http://localhost').searchParams.get('lessonId')) })
      },
    },
    {
      path: API_BASE + '/lessons/generate',
      methods: ['POST'],
      handler: async request => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const { source, courseCode, topic, docId, syllabusDocId } = await readJsonBody(request)
        const course = profile.courses.find(c => c.code === courseCode)
        if (!course || !['kb_doc', 'topic', 'weakest'].includes(source)) {
          throw new WorkbenchError('INVALID_INPUT', '请选择有效科目和微课来源', 400)
        }
        const doc = source === 'kb_doc' ? await readKbDoc(root, profile, docId) : null
        if (doc && doc.courseCode !== courseCode) throw new WorkbenchError('INVALID_INPUT', '讲义须属于当前科目', 400)
        const selected = syllabusDocId || (await listKbDocs(root, profile, { course: courseCode, docType: 'syllabus' })).items[0]?.docId
        const syllabus = selected ? await readKbDoc(root, profile, selected) : null
        if (syllabus && (syllabus.courseCode !== courseCode || syllabus.docType !== 'syllabus')) {
          throw new WorkbenchError('INVALID_INPUT', '请选择当前科目的考纲文档', 400)
        }
        const tutorStyle = getPreferences(await readState(root)).tutorStyle
        const input = { course, source, topic, doc, syllabus, tutorStyle }
        const { text, model } = await invokeHostLlm(ctx, { ...lessons.buildLessonGeneratePrompt(input), maxTokens: 8000 })
        const lesson = await lessons.saveLesson(root, lessons.parseAiLessonJson(text, input))
        return ok({ lesson, syllabusUsed: lesson.syllabusAware, model }, 201)
      },
    },
    {
      path: API_BASE + '/lessons/progress',
      methods: ['POST'],
      handler: async request => {
        const root = resolveRoot()
        await requireProfile(root)
        const { lessonId, unitId, completed } = await readJsonBody(request)
        return ok({ lesson: await lessons.updateUnitProgress(root, lessonId, unitId, completed) })
      },
    },
    {
      path: API_BASE + '/lessons/feynman',
      methods: ['POST'],
      handler: async request => {
        const root = resolveRoot()
        await requireProfile(root)
        const { lessonId, unitId, explanation } = await readJsonBody(request)
        const unit = lessons.findUnit(await lessons.getLesson(root, lessonId), unitId)
        const tutorStyle = getPreferences(await readState(root)).tutorStyle
        const { text, model } = await invokeHostLlm(ctx, lessons.buildFeynmanPrompt({ unit, explanation, tutorStyle }))
        const result = lessons.parseFeynmanJson(text)
        const lesson = await lessons.saveUnitFeynman(root, lessonId, unitId, result)
        return ok({ ...result, lesson, model })
      },
    },
    {
      path: API_BASE + '/lessons/ask',
      methods: ['POST'],
      handler: async request => {
        const root = resolveRoot()
        await requireProfile(root)
        const { lessonId, unitId, question: custom, quickAction = 'custom' } = await readJsonBody(request)
        const actions = new Map([['simpler_example', '换个生活例子重讲'], ['exam_trick', '举道真题考法'], ['custom', custom]])
        if (!actions.has(quickAction)) throw new WorkbenchError('INVALID_INPUT', '无效的追问方式', 400)
        const question = actions.get(quickAction)
        const unit = lessons.findUnit(await lessons.getLesson(root, lessonId), unitId)
        const tutorStyle = getPreferences(await readState(root)).tutorStyle
        const { text: answer, model } = await invokeHostLlm(ctx, lessons.buildUnitAskPrompt({ unit, question, tutorStyle }))
        const lesson = await lessons.appendUnitQa(root, lessonId, unitId, question, answer)
        return ok({ lesson, answer, model })
      },
    },
    {
      path: API_BASE + '/lessons/delete',
      methods: ['POST'],
      handler: async request => {
        const root = resolveRoot()
        await requireProfile(root)
        const { lessonId } = await readJsonBody(request)
        return ok(await lessons.deleteLesson(root, lessonId))
      },
    },
    {
      path: `${API_BASE}/exam-papers`,
      methods: ['GET'],
      handler: async (request) => {
        const root = resolveRoot()
        await requireProfile(root)
        const url = new URL(request.url, 'http://localhost')
        const courseCode = url.searchParams.get('course') || ''
        let quizHistory = null
        try {
          quizHistory = await readQuizHistory(root)
        } catch {
          quizHistory = null
        }
        const data = await listExamPapers(root, { courseCode, quizHistory })
        return ok(data)
      },
    },
    {
      path: `${API_BASE}/exam-papers/detail`,
      methods: ['GET'],
      handler: async (request) => {
        const root = resolveRoot()
        await requireProfile(root)
        const url = new URL(request.url, 'http://localhost')
        const paperId = url.searchParams.get('paperId') || ''
        const paper = await getExamPaper(root, paperId)
        return ok({ paper })
      },
    },
    {
      path: `${API_BASE}/exam-papers/parse`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request, 2 * 1024 * 1024)
        const source = body.source === 'kb_doc' ? 'kb_doc' : body.source === 'pasted_text' ? 'pasted_text' : ''
        if (!source) {
          throw new WorkbenchError('INVALID_INPUT', 'source 必须为 kb_doc 或 pasted_text', 400)
        }

        let rawText = ''
        let courseCode = typeof body.courseCode === 'string' ? body.courseCode.trim() : ''
        let title = typeof body.title === 'string' ? body.title.trim() : ''
        const year = typeof body.year === 'string' ? body.year.trim() : ''
        let sourceDocId = null

        if (source === 'kb_doc') {
          const doc = await readKbDoc(root, profile, body.docId)
          rawText = doc.content
          sourceDocId = doc.docId
          if (!courseCode && doc.courseCode) courseCode = doc.courseCode
          if (!title && doc.title) title = doc.title
        } else {
          rawText = typeof body.rawText === 'string' ? body.rawText : ''
        }

        const course = (profile.courses || []).find((c) => c.code === courseCode)
        if (!course) {
          throw new WorkbenchError('COURSE_NOT_FOUND', `未找到科目: ${courseCode || '未指定'}`, 404)
        }

        const built = buildExamPaperParsePrompt({ rawText, course, title, year })
        const llmRes = await invokeHostLlm(ctx, {
          systemPrompt: built.systemPrompt,
          userPrompt: built.userPrompt,
          maxTokens: 6000,
        })
        const draftPaper = parseAiExamPaperDraft(llmRes.text, {
          course,
          title,
          year,
          sourceType: source,
          sourceDocId,
        })
        return ok({ draftPaper, truncated: built.truncated, model: llmRes.model })
      },
    },
    {
      path: `${API_BASE}/exam-papers/save`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request, 6 * 1024 * 1024)
        if (!body.paper || typeof body.paper !== 'object' || Array.isArray(body.paper)) {
          throw new WorkbenchError('INVALID_INPUT', '缺少 paper 对象', 400)
        }
        const course = (profile.courses || []).find((c) => c.code === body.paper.courseCode)
        if (!course) {
          throw new WorkbenchError('COURSE_NOT_FOUND', `真题卷所属科目不在当前方案中: ${body.paper.courseCode || '未指定'}`, 404)
        }
        if (body.overwrite !== undefined && typeof body.overwrite !== 'boolean') {
          throw new WorkbenchError('INVALID_INPUT', 'overwrite 必须为布尔值', 400)
        }
        const paper = await saveExamPaper(
          root,
          { ...body.paper, courseName: course.name },
          { overwrite: body.overwrite === true },
        )
        return ok({ paper }, 201)
      },
    },
    {
      path: `${API_BASE}/exam-papers/delete`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        await requireProfile(root)
        const body = await readJsonBody(request)
        const res = await deleteExamPaper(root, body.paperId)
        return ok(res)
      },
    },
    {
      path: `${API_BASE}/cards/update`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request)
        const res = await updateCard(root, profile, body)
        return ok(res)
      },
    },
    {
      path: `${API_BASE}/cards/delete`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request)
        const res = await deleteCard(root, profile, body)
        return ok(res)
      },
    },
    {
      path: `${API_BASE}/mistakes/update`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request)
        const { mistakeId, ...patch } = body
        const res = await updateMistake(root, profile, mistakeId, patch)
        return ok(res)
      },
    },
    {
      path: `${API_BASE}/mistakes/delete`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        const profile = await requireProfile(root)
        const body = await readJsonBody(request)
        const res = await deleteMistake(root, profile, body.mistakeId, {
          expectedFingerprint: typeof body.expectedFingerprint === 'string' ? body.expectedFingerprint : '',
        })
        return ok(res)
      },
    },
    {
      path: `${API_BASE}/tts/speak`,
      methods: ['POST'],
      handler: async (request) => {
        const root = resolveRoot()
        await requireProfile(root)
        const body = await readJsonBody(request)
        const state = await readState(root)
        const savedTts = getPreferences(state, { includeSecret: true }).ttsConfig
        const effectiveConfig = body.overrideConfig !== undefined
          ? normalizeTtsConfig(body.overrideConfig, savedTts)
          : savedTts
        if (effectiveConfig.mode !== 'external' && body.overrideConfig === undefined) {
          throw new WorkbenchError('TTS_EXTERNAL_DISABLED', '当前未启用外置 TTS 服务，请在「复盘与配置」中开启', 400)
        }
        const speed = body.speed === undefined ? 1.0 : body.speed
        const { audioBuffer, contentType } = await synthesizeExternalSpeech(effectiveConfig, {
          text: body.text,
          speed,
        })
        return new Response(audioBuffer, {
          status: 200,
          headers: {
            'content-type': contentType,
            'cache-control': 'no-store',
          },
        })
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
