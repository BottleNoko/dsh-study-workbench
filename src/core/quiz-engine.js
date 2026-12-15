import { readFile } from 'node:fs/promises'
import { escapeHtml } from './html.js'
import { readJsonIfExists, updateFileAtomic } from './atomic-fs.js'
import { computeCardMasteryScore } from './mastery.js'
import { getQuizStyleInstruction, getTutorStyleInstruction, resolveTutorStyle } from './prompt-builder.js'
import { formatLocalDate } from './schedule.js'
import { resolveSafePath, WorkbenchError } from './workspace.js'

export const QUIZ_HISTORY_REL_PATH = '.workbench/quiz-history.json'
const MAX_HISTORY_SESSIONS = 30
const MAX_STORED_ATTEMPTS = 50

export const QUESTION_TYPES = new Set(['single', 'multiple', 'term', 'short'])
export const QUIZ_SOURCES = new Set(['ai_course', 'ai_weakest', 'ai_kb', 'ai_exam_mimic', 'local_cards', 'local_mistakes', 'exam_paper'])

export const QUESTION_TYPE_LABEL = Object.freeze({
  single: '单项选择题',
  multiple: '多项选择题',
  term: '名词解释题',
  short: '简答题',
})

export const QUESTION_TYPE_SHORT = Object.freeze({
  single: '单选',
  multiple: '多选',
  term: '名词解释',
  short: '简答',
})

export const DEFAULT_QUESTION_SCORE = Object.freeze({
  single: 2,
  multiple: 3,
  term: 5,
  short: 10,
})

export const QUIZ_PRESETS = Object.freeze({
  quick5: Object.freeze({
    key: 'quick5',
    label: '快速 5 题（3 单选 + 1 多选 + 1 简答）',
    counts: Object.freeze({ single: 3, multiple: 1, term: 0, short: 1 }),
  }),
  objective5: Object.freeze({
    key: 'objective5',
    label: '客观冲刺 5 题（3 单选 + 2 多选）',
    counts: Object.freeze({ single: 3, multiple: 2, term: 0, short: 0 }),
  }),
  full8: Object.freeze({
    key: 'full8',
    label: '全真小卷 8 题（4 单选 + 2 多选 + 1 名解 + 1 简答）',
    counts: Object.freeze({ single: 4, multiple: 2, term: 1, short: 1 }),
  }),
  full20: Object.freeze({
    key: 'full20',
    label: '全真模拟大卷 20 题（12单+4多+2名解+2简答 · 90分钟）',
    durationMinutes: 90,
    batched: true,
    counts: Object.freeze({ single: 12, multiple: 4, term: 2, short: 2 }),
  }),
  exam28: Object.freeze({
    key: 'exam28',
    label: '自考标准全真卷 28 题（15单+5多+4名解+4简答 · 150分钟）',
    durationMinutes: 150,
    batched: true,
    counts: Object.freeze({ single: 15, multiple: 5, term: 4, short: 4 }),
  }),
})

export function roundHalfScore(val) {
  return Math.round(Number(val) * 2) / 2
}

/**
 * 归一化客观题选项字母（严格类型校验，仅接受字符串或字符串数组，拒绝布尔/数字/对象，解决 P1-04）。
 */
export function normalizeOptionLetters(raw) {
  if (raw === undefined || raw === null || raw === '') return ''
  let text = ''
  if (Array.isArray(raw)) {
    for (const el of raw) {
      if (typeof el !== 'string') {
        throw new WorkbenchError('INVALID_INPUT', '客观题答案数组元素必须为字符串', 400)
      }
    }
    text = raw.join('')
  } else if (typeof raw === 'string') {
    text = raw
  } else {
    throw new WorkbenchError('INVALID_INPUT', '客观题答案必须为字符串或选项字母数组', 400)
  }
  const letters = text.toUpperCase().match(/[A-F]/g) || []
  return [...new Set(letters)].sort().join('')
}

/**
 * 确定性客观题判分（纯函数）。
 */
export function gradeObjectiveAnswer(type, userAnswer, standardAnswer, maxScore = DEFAULT_QUESTION_SCORE[type] || 2) {
  if (type !== 'single' && type !== 'multiple') {
    throw new WorkbenchError('INVALID_INPUT', `非客观题无法自动判分: ${type}`, 400)
  }
  if (typeof maxScore !== 'number' || !Number.isFinite(maxScore) || maxScore <= 0 || maxScore > 50) {
    throw new WorkbenchError('INVALID_INPUT', '题目分值必须为 0..50 的有限正数', 400)
  }
  const normUser = normalizeOptionLetters(userAnswer)
  const normStd = normalizeOptionLetters(standardAnswer)
  const passed = Boolean(normStd) && normUser === normStd
  return {
    passed,
    earnedScore: passed ? maxScore : 0,
    maxScore,
    normUser,
    normStd,
  }
}

export function buildAiQuizPrompts({
  source,
  course,
  preset = 'quick5',
  tutorStyle = 'direct',
  weakestTopics = [],
  kbDoc = null,
  sampleCards = [],
  countsOverride = null,
  avoidTopics = [],
  focusTopic = '',
}) {
  if (!['ai_course', 'ai_weakest', 'ai_kb', 'ai_exam_mimic'].includes(source)) {
    throw new WorkbenchError('INVALID_INPUT', `不支持的 AI 组卷来源: ${source}`, 400)
  }
  if (!Object.hasOwn(QUIZ_PRESETS, preset)) {
    throw new WorkbenchError('INVALID_INPUT', `不支持的试卷配比: ${preset}`, 400)
  }
  const presetObj = QUIZ_PRESETS[preset]
  const resolvedStyle = resolveTutorStyle(tutorStyle)
  const quizStyleInst = getQuizStyleInstruction(resolvedStyle)

  const c = countsOverride || presetObj.counts
  const specLines = []
  if (c.single > 0) specLines.push(`${c.single} 道单项选择题（type="single"，每题 2 分，4 个选项 A/B/C/D，answer 为单个字母如 "B"）`)
  if (c.multiple > 0) specLines.push(`${c.multiple} 道多项选择题（type="multiple"，每题 3 分，4~5 个选项 A/B/C/D/E，answer 为至少 2 个字母组合如 "ABD"）`)
  if (c.term > 0) specLines.push(`${c.term} 道名词解释题（type="term"，每题 5 分，options 为空数组 []）`)
  if (c.short > 0) specLines.push(`${c.short} 道简答题（type="short"，每题 10 分，options 为空数组 []）`)

  let title = `${course.name} · AI 模拟测验卷`
  let contextBlock = ''

  if (source === 'ai_weakest') {
    title = `${course.name} · 木桶短板专项模拟卷`
    const topicsText = weakestTopics.length > 0
      ? weakestTopics.map((t, i) => `${i + 1}. 考点「${t.tag}」（当前短板分 ${t.weakestScore} 分，薄弱卡 ${t.weakCardCount} 张）`).join('\n')
      : '（当前尚无已学短板记录，请围绕本科目核心高频考点命题）'
    const sampleText = sampleCards.slice(0, 8).map((card, i) => `${i + 1}. [${card.tag}] Q: ${card.question} / A: ${card.answer.slice(0, 120)}`).join('\n')
    contextBlock = `【定向攻克木桶短板考点】\n${topicsText}${sampleText ? `\n\n【短板考点参考背诵卡】\n${sampleText}` : ''}`
  } else if (source === 'ai_kb') {
    if (!kbDoc) throw new WorkbenchError('INVALID_INPUT', '按知识库文档出卷必须指定 docId', 400)
    title = `${course.name} · 《${kbDoc.title}》专项模拟卷`
    contextBlock = `【严格依据以下本地知识库原文命题，切勿脱离原文编造】\n资料标题：${kbDoc.title}\n\n${String(kbDoc.content || '').slice(0, 14000)}`
  } else if (source === 'ai_exam_mimic') {
    if (!kbDoc) throw new WorkbenchError('INVALID_INPUT', '仿照真题卷出新题必须指定已上传的真题文档 docId', 400)
    title = `${course.name} · 仿《${kbDoc.title}》全真模拟卷`
    contextBlock = [
      '【仿照历年真题风格命制全新模拟卷】',
      `下面是一份用户上传的真实历年真题/习题资料《${kbDoc.title}》。请你仔细分析它的：`,
      '1) 设问口吻与题干风格；',
      '2) 干扰项设计套路与易混维度；',
      '3) 难度梯度与考查重点。',
      '然后命制一套**同风格、同难度、同考查维度，但题干与选项完全原创的全新仿真模拟卷**（严禁直接照搬原题！）。',
      '',
      String(kbDoc.content || '').slice(0, 14000),
    ].join('\n')
  } else {
    const cleanFocus = typeof focusTopic === 'string' ? focusTopic.replace(/[\r\n]+/g, ' ').trim().slice(0, 200) : ''
    const sampleText = sampleCards.slice(0, 8).map((card, i) => `${i + 1}. [${card.tag}] Q: ${card.question}`).join('\n')
    if (cleanFocus) {
      title = `${course.name} · 「${cleanFocus}」专项小测`
      contextBlock = `【命题范围限定】请严格围绕课程「${course.code} ${course.name}」的本节核心知识点「${cleanFocus}」命制全部题目，不要偏离该知识点。${sampleText ? `\n\n【相关背诵卡参考】\n${sampleText}` : ''}`
    } else {
      contextBlock = `【命题范围】课程「${course.code} ${course.name}」核心考纲知识点。${sampleText ? `\n\n【当前已建背诵卡参考范围】\n${sampleText}` : ''}`
    }
  }

  const systemPrompt = [
    '你是专业的中国高等教育自学考试命题专家。',
    '请严格只输出一个合法 JSON 对象，不要输出任何前言、后语、解释或 Markdown 以外的多余文字。',
    quizStyleInst,
  ].join('')

  const avoidBlock = Array.isArray(avoidTopics) && avoidTopics.length > 0
    ? `\n\n【防撞题要求】以下知识点已在本套试卷客观题中考查过，本批主观题请尽量避开重复设问，拓展覆盖其他核心考点：\n${avoidTopics.slice(0, 25).join('、')}`
    : ''

  const userPrompt = [
    `请为课程「${course.code} ${course.name}」命制一套结构化模拟测验卷，严格包含以下题型配比：`,
    ...specLines.map((s) => `- ${s}`),
    '',
    `${contextBlock}${avoidBlock}`,
    '',
    '请严格按以下 JSON Schema 输出：',
    '{',
    '  "items": [',
    '    {',
    '      "type": "single | multiple | term | short",',
    '      "tag": "所属章节或考点标签",',
    '      "score": 2,',
    '      "stem": "完整题干（选择题末尾可带括号）",',
    '      "options": ["A. 选项一", "B. 选项二", "C. 选项三", "D. 选项四"],',
    '      "answer": "标准答案（单选如 B，多选如 ABD，主观题给清晰采分点）",',
    '      "explanation": "依据考纲/原文的采分点解析与防坑提醒"',
    '    }',
    '  ]',
    '}',
  ].join('\n')

  return { systemPrompt, userPrompt, title, preset: presetObj.key }
}

export function extractOptionLetterFromText(optText, idx) {
  const m = String(optText || '').trim().match(/^([A-F])[.、．:：)）\s]/i)
  if (m) return m[1].toUpperCase()
  return idx < 6 ? String.fromCharCode(65 + idx) : ''
}

/**
 * 严格解析并校验 AI 输出的模拟试卷 JSON（解决 P1-04：拒绝无解题、重复选项、部分非法题与错误配比）。
 */
export function parseAiQuizJson(rawText, { defaultTag = '综合考点', preset = null, expectedCounts = null, enforceDefaultScores = false } = {}) {
  const raw = String(rawText || '').trim()
  const match = raw.match(/\{[\s\S]*\}/)
  if (!match) {
    throw new WorkbenchError('AI_PARSE_FAILED', 'AI 未返回合法的结构化模拟试卷 JSON，请重试', 502)
  }

  let parsed
  try {
    parsed = JSON.parse(match[0])
  } catch {
    throw new WorkbenchError('AI_PARSE_FAILED', 'AI 返回的试卷 JSON 语法损坏，请重试', 502)
  }

  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items) || parsed.items.length === 0) {
    throw new WorkbenchError('AI_PARSE_FAILED', 'AI 返回的试卷缺少有效 items 数组，请重试', 502)
  }
  if (parsed.items.length > 30) {
    throw new WorkbenchError('AI_PARSE_FAILED', 'AI 返回题目数量超过 30 题上限，请重试', 502)
  }

  const validItems = []
  const actualCounts = { single: 0, multiple: 0, term: 0, short: 0 }

  for (let idx = 0; idx < parsed.items.length; idx += 1) {
    const it = parsed.items[idx]
    if (!it || typeof it !== 'object' || Array.isArray(it)) {
      throw new WorkbenchError('AI_PARSE_FAILED', `第 ${idx + 1} 题结构无效，已拒绝整卷`, 502)
    }
    const type = typeof it.type === 'string' && QUESTION_TYPES.has(it.type.trim()) ? it.type.trim() : null
    if (!type) {
      throw new WorkbenchError('AI_PARSE_FAILED', `第 ${idx + 1} 题题型无效，已拒绝整卷`, 502)
    }
    const stem = typeof it.stem === 'string' ? it.stem.trim() : ''
    const answer = typeof it.answer === 'string' ? it.answer.trim() : ''
    if (!stem || !answer) {
      throw new WorkbenchError('AI_PARSE_FAILED', `第 ${idx + 1} 题缺少题干或标准答案，已拒绝整卷`, 502)
    }

    let options = []
    let cleanAnswer = answer
    if (type === 'single' || type === 'multiple') {
      if (!Array.isArray(it.options)) {
        throw new WorkbenchError('AI_PARSE_FAILED', `第 ${idx + 1} 题选择题缺少选项数组`, 502)
      }
      options = it.options.map((o) => (typeof o === 'string' ? o.trim() : '')).filter(Boolean)
      if (options.length < 2 || options.length > 6) {
        throw new WorkbenchError('AI_PARSE_FAILED', `第 ${idx + 1} 题选项数量必须为 2..6 项`, 502)
      }
      const optionLetters = new Set()
      for (let oIdx = 0; oIdx < options.length; oIdx += 1) {
        const letter = extractOptionLetterFromText(options[oIdx], oIdx)
        if (!letter || optionLetters.has(letter)) {
          throw new WorkbenchError('AI_PARSE_FAILED', `第 ${idx + 1} 题存在重复或非法选项标签`, 502)
        }
        optionLetters.add(letter)
      }
      const normAns = normalizeOptionLetters(answer)
      if (!normAns) {
        throw new WorkbenchError('AI_PARSE_FAILED', `第 ${idx + 1} 题选择题标准答案无效`, 502)
      }
      if (type === 'single' && normAns.length !== 1) {
        throw new WorkbenchError('AI_PARSE_FAILED', `第 ${idx + 1} 题单选题答案必须为单一选项`, 502)
      }
      if (type === 'multiple' && normAns.length < 2) {
        throw new WorkbenchError('AI_PARSE_FAILED', `第 ${idx + 1} 题多选题答案至少包含 2 个选项`, 502)
      }
      for (const ch of normAns) {
        if (!optionLetters.has(ch)) {
          throw new WorkbenchError('AI_PARSE_FAILED', `第 ${idx + 1} 题标准答案 ${ch} 超出实际选项集合`, 502)
        }
      }
      cleanAnswer = normAns
    }

    const rawScore = Number(it.score)
    const score = enforceDefaultScores
      ? DEFAULT_QUESTION_SCORE[type]
      : Number.isFinite(rawScore) && rawScore >= 0.5 && rawScore <= 50
        ? roundHalfScore(rawScore)
        : DEFAULT_QUESTION_SCORE[type]
    const cleanTag = (typeof it.tag === 'string' && it.tag.trim() ? it.tag : defaultTag)
      .replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || '综合考点'

    actualCounts[type] += 1
    validItems.push({
      id: `q_${validItems.length + 1}`,
      type,
      tag: cleanTag,
      score,
      stem: stem.slice(0, 3000),
      options: options.map((o) => o.slice(0, 600)),
      answer: cleanAnswer.slice(0, 3000),
      explanation: typeof it.explanation === 'string' ? it.explanation.trim().slice(0, 3000) : '',
      sourceCardId: null,
    })
  }

  const targetCounts = expectedCounts || (preset && Object.hasOwn(QUIZ_PRESETS, preset) ? QUIZ_PRESETS[preset].counts : null)
  if (targetCounts) {
    for (const t of ['single', 'multiple', 'term', 'short']) {
      if (actualCounts[t] !== (targetCounts[t] || 0)) {
        throw new WorkbenchError(
          'AI_PARSE_FAILED',
          `AI 输出题型配比不符（期望单选 ${targetCounts.single || 0}/多选 ${targetCounts.multiple || 0}/名解 ${targetCounts.term || 0}/简答 ${targetCounts.short || 0}，实际单选 ${actualCounts.single}/多选 ${actualCounts.multiple}/名解 ${actualCounts.term}/简答 ${actualCounts.short}），请重试`,
          502,
        )
      }
    }
  }

  return validItems
}

function inferTypeFromMistakeLabel(rawType) {
  const s = String(rawType || '')
  if (s.includes('名词解释')) return 'term'
  return 'short'
}

/**
 * 本地离线快速抽考（零模型耗时、断网可用）。
 */
export function generateLocalQuiz({
  source,
  course,
  cards = [],
  mistakes = [],
  count = 5,
  tag = '',
  todayStr = formatLocalDate(),
}) {
  if (!Number.isInteger(count) || count < 3 || count > 15) {
    throw new WorkbenchError('INVALID_INPUT', '本地抽考题数必须为 3..15 的整数', 400)
  }

  if (source === 'local_cards') {
    let pool = cards.filter((c) => c.courseCode === course.code)
    if (tag && tag.trim()) {
      pool = pool.filter((c) => c.tag === tag.trim())
    }
    if (pool.length === 0) {
      throw new WorkbenchError('QUIZ_SOURCE_EMPTY', `科目 ${course.code} ${course.name} 当前筛选下没有可用于抽考的背诵卡`, 404)
    }
    const ranked = pool
      .map((c) => ({ card: c, score: computeCardMasteryScore(c, todayStr) }))
      .sort((a, b) => {
        const aScore = a.score === null ? 55 : a.score
        const bScore = b.score === null ? 55 : b.score
        if (aScore !== bScore) return aScore - bScore
        if (a.card.isDue !== b.card.isDue) return a.card.isDue ? -1 : 1
        return a.card.cardId.localeCompare(b.card.cardId)
      })
      .slice(0, count)

    const items = ranked.map(({ card }, idx) => ({
      id: `q_${idx + 1}`,
      type: 'short',
      tag: card.tag || '背诵卡抽考',
      score: DEFAULT_QUESTION_SCORE.short,
      stem: card.question,
      options: [],
      answer: card.answer,
      explanation: '来源：本地背诵卡（交卷自评后可同步更新 SM-2 / FSRS 复习进度）',
      sourceCardId: card.cardId,
    }))

    return {
      paperId: `paper_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: `${course.name}${tag ? ` · ${tag}` : ''} · 背诵卡离线抽考卷`,
      source,
      courseCode: course.code,
      courseName: course.name,
      createdAt: new Date().toISOString(),
      totalScore: items.reduce((sum, it) => sum + it.score, 0),
      items,
    }
  }

  if (source === 'local_mistakes') {
    const pool = mistakes.filter((m) => m.courseCode === course.code && m.status !== 'mastered')
    if (pool.length === 0) {
      throw new WorkbenchError('QUIZ_SOURCE_EMPTY', `科目 ${course.code} ${course.name} 当前没有未掌握错题可用于重做卷`, 404)
    }
    const picked = pool.slice(0, count)
    const items = picked.map((m, idx) => {
      const qType = inferTypeFromMistakeLabel(m.questionType)
      return {
        id: `q_${idx + 1}`,
        type: qType,
        tag: m.topic || '错题重做',
        score: DEFAULT_QUESTION_SCORE[qType],
        stem: m.originalQuestion || `${m.topic}（${m.questionType || '重做题'}）`,
        options: [],
        answer: m.standardAnswer || '（请核对错题本标准答案）',
        explanation: m.reason ? `历史失分原因：${m.reason}` : '来源：历史未掌握错题',
        sourceCardId: null,
        sourceMistakeId: m.mistakeId,
      }
    })
    return {
      paperId: `paper_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: `${course.name} · 错题回炉重做卷`,
      source,
      courseCode: course.code,
      courseName: course.name,
      createdAt: new Date().toISOString(),
      totalScore: items.reduce((sum, it) => sum + it.score, 0),
      items,
    }
  }

  throw new WorkbenchError('INVALID_INPUT', `不支持的本地组卷来源: ${source}`, 400)
}

export function buildSubjectiveGradePrompt({ course, items, tutorStyle = 'direct' }) {
  const styleInst = getTutorStyleInstruction(tutorStyle)
  const systemPrompt = [
    '你是专业的中国高等教育自学考试阅卷老师。请严格对照参考答案采分点逐题批改学生作答，只输出一个合法 JSON 对象，不输出多余寒暄。',
    styleInst,
  ].join('')

  const listText = items
    .map(
      (it, idx) =>
        `### 题目 ${idx + 1}（id: "${it.id}"，题型：${QUESTION_TYPE_SHORT[it.type] || '简答'}，满分 ${it.maxScore} 分）\n题干：${it.stem}\n参考采分点：${it.standardAnswer}\n学生作答：${it.userAnswer || '（未作答）'}`,
    )
    .join('\n\n')

  const userPrompt = [
    `请批改以下「${course.code} ${course.name}」主观题作答，按采分点给分（得分达到满分 60% 及以上记 passed: true，否则 passed: false）：`,
    '',
    listText,
    '',
    '严格只输出如下 JSON 格式（必须覆盖上述全部 id，不得遗漏或重复）：',
    '{',
    '  "grades": [',
    '    {',
    '      "id": "q_1",',
    '      "passed": false,',
    '      "earnedScore": 4,',
    '      "hitPoints": ["答对的采分点1"],',
    '      "missingPoints": ["遗漏或答错的关键点1"],',
    '      "feedback": "简明扼要的阅卷评语",',
    '      "reason": "一句话失分原因（若 passed 为 true 可为空字符串）"',
    '    }',
    '  ]',
    '}',
  ].join('\n')

  return { systemPrompt, userPrompt }
}

/**
 * 严格解析 AI 主观题批改 JSON（解决 P1-05：拒绝缺题、重复 ID、未知 ID、非布尔 passed 与分数矛盾）。
 */
export function parseSubjectiveGradeJson(rawText, items) {
  const raw = String(rawText || '').trim()
  const match = raw.match(/\{[\s\S]*\}/)
  if (!match) {
    throw new WorkbenchError('AI_PARSE_FAILED', 'AI 未返回合法的主观题批改 JSON，请重试或改用对照自评', 502)
  }
  let parsed
  try {
    parsed = JSON.parse(match[0])
  } catch {
    throw new WorkbenchError('AI_PARSE_FAILED', 'AI 主观题批改 JSON 解析失败，请重试或改用对照自评', 502)
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.grades)) {
    throw new WorkbenchError('AI_PARSE_FAILED', 'AI 主观题批改缺少 grades 数组', 502)
  }

  const expectedIds = new Set(items.map((it) => it.id))
  const byId = new Map()
  for (const g of parsed.grades) {
    if (!g || typeof g !== 'object' || typeof g.id !== 'string' || !g.id.trim()) {
      throw new WorkbenchError('AI_PARSE_FAILED', 'AI 批改项缺少合法 id', 502)
    }
    const id = g.id.trim()
    if (!expectedIds.has(id)) {
      throw new WorkbenchError('AI_PARSE_FAILED', `AI 批改返回了未知题目 id: ${id}`, 502)
    }
    if (byId.has(id)) {
      throw new WorkbenchError('AI_PARSE_FAILED', `AI 批改返回了重复题目 id: ${id}`, 502)
    }
    byId.set(id, g)
  }

  if (byId.size !== items.length) {
    throw new WorkbenchError('AI_PARSE_FAILED', 'AI 批改缺少部分主观题结果，请重试或改用对照自评', 502)
  }

  return items.map((it) => {
    const found = byId.get(it.id)
    if (typeof found.passed !== 'boolean') {
      throw new WorkbenchError('AI_PARSE_FAILED', `题目 ${it.id} 的 passed 必须为严格布尔值`, 502)
    }
    if (typeof found.earnedScore !== 'number' || !Number.isFinite(found.earnedScore)) {
      throw new WorkbenchError('AI_PARSE_FAILED', `题目 ${it.id} 的 earnedScore 必须为有限数字`, 502)
    }
    const earnedScore = roundHalfScore(Math.max(0, Math.min(it.maxScore, found.earnedScore)))
    const threshold = roundHalfScore(it.maxScore * 0.6)
    const passed = earnedScore >= threshold
    return {
      id: it.id,
      passed,
      earnedScore,
      maxScore: it.maxScore,
      hitPoints: Array.isArray(found.hitPoints) ? found.hitPoints.map(String).filter(Boolean) : [],
      missingPoints: Array.isArray(found.missingPoints) ? found.missingPoints.map(String).filter(Boolean) : [],
      feedback: typeof found.feedback === 'string' ? found.feedback.trim() : '',
      reason: typeof found.reason === 'string' ? found.reason.trim() : (passed ? '' : '主观题漏答核心采分点'),
    }
  })
}

export function buildMistakePayloadFromQuizItem(course, item, gradedItem, dateStr = formatLocalDate()) {
  const firstLine = String(item.stem || '').split('\n')[0].trim().slice(0, 60)
  const topic = item.sourceMistakeId
    ? String(item.tag || firstLine).slice(0, 120)
    : `${item.tag || '模拟测验'} · ${firstLine}`.slice(0, 120)
  const originalQuestion = [
    String(item.stem || '').trim(),
    ...(Array.isArray(item.options) ? item.options.map((o) => String(o).trim()).filter(Boolean) : []),
  ].join('\n')
  const standardAnswer = [
    String(item.answer || '').trim(),
    item.explanation ? `解析：${String(item.explanation).trim()}` : '',
  ].filter(Boolean).join('\n')

  return {
    date: dateStr,
    course: `${course.code} ${course.name}`,
    questionType: QUESTION_TYPE_SHORT[item.type] || '简答',
    topic,
    originalQuestion: originalQuestion.slice(0, 4000),
    myAnswer: String(gradedItem?.userAnswer || '').trim().slice(0, 4000) || '（未作答）',
    standardAnswer: standardAnswer.slice(0, 4000),
    reason: String(gradedItem?.reason || '').trim().slice(0, 500) || '模拟测验答错/漏采分点',
    ...(item.sourceMistakeId ? { sourceMistakeId: item.sourceMistakeId } : {}),
  }
}

function validateHistoryDoc(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new WorkbenchError('QUIZ_HISTORY_CORRUPTED', 'quiz-history.json 顶层结构异常，已拒绝覆盖', 409)
  }
  if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.sessions)) {
    throw new WorkbenchError('QUIZ_HISTORY_CORRUPTED', 'quiz-history.json 版本或 sessions 结构异常，已拒绝覆盖', 409)
  }
  if (parsed.attempts !== undefined && (!parsed.attempts || typeof parsed.attempts !== 'object' || Array.isArray(parsed.attempts))) {
    throw new WorkbenchError('QUIZ_HISTORY_CORRUPTED', 'quiz-history.json attempts 结构异常，已拒绝覆盖', 409)
  }
  if (parsed.paperStats !== undefined && (!parsed.paperStats || typeof parsed.paperStats !== 'object' || Array.isArray(parsed.paperStats))) {
    throw new WorkbenchError('QUIZ_HISTORY_CORRUPTED', 'quiz-history.json paperStats 结构异常，已拒绝覆盖', 409)
  }
  return {
    schemaVersion: 1,
    sessions: parsed.sessions,
    attempts: parsed.attempts || {},
    paperStats: parsed.paperStats || {},
  }
}

export async function readQuizHistory(root) {
  const filePath = resolveSafePath(root, QUIZ_HISTORY_REL_PATH)
  let raw = null
  try {
    raw = await readFile(filePath, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return { schemaVersion: 1, sessions: [], attempts: {}, paperStats: {} }
    }
    throw err
  }
  const data = JSON.parse(raw)
  return validateHistoryDoc(data)
}

export async function appendQuizHistory(root, session, attemptRecord = null) {
  const filePath = resolveSafePath(root, QUIZ_HISTORY_REL_PATH)
  let saved = null
  await updateFileAtomic(filePath, (raw) => {
    const doc = raw !== null
      ? validateHistoryDoc(JSON.parse(raw))
      : { schemaVersion: 1, sessions: [], attempts: {}, paperStats: {} }
    doc.sessions = [session, ...doc.sessions].slice(0, MAX_HISTORY_SESSIONS)
    if (session && session.source === 'exam_paper' && typeof session.sourcePaperId === 'string' && session.sourcePaperId) {
      const pid = session.sourcePaperId
      const acc = typeof session.accuracyPct === 'number' && Number.isFinite(session.accuracyPct) ? session.accuracyPct : null
      const prev = Object.hasOwn(doc.paperStats, pid) ? doc.paperStats[pid] : {
        attemptCount: 0,
        lastAccuracyPct: null,
        bestAccuracyPct: null,
        lastAttemptDate: null,
      }
      doc.paperStats[pid] = {
        attemptCount: Number(prev.attemptCount || 0) + 1,
        lastAccuracyPct: acc !== null ? acc : prev.lastAccuracyPct,
        bestAccuracyPct: acc !== null && (prev.bestAccuracyPct === null || acc > prev.bestAccuracyPct) ? acc : prev.bestAccuracyPct,
        lastAttemptDate: typeof session.date === 'string' ? session.date : prev.lastAttemptDate,
      }
    }
    if (attemptRecord && attemptRecord.attemptId) {
      doc.attempts[attemptRecord.attemptId] = attemptRecord.result
      const keys = Object.keys(doc.attempts)
      if (keys.length > MAX_STORED_ATTEMPTS) {
        for (const oldKey of keys.slice(0, keys.length - MAX_STORED_ATTEMPTS)) {
          delete doc.attempts[oldKey]
        }
      }
    }
    saved = session
    return `${JSON.stringify(doc, null, 2)}\n`
  })
  return saved
}

export async function updateQuizSessionImportedCount(root, sessionId, addedCount) {
  if (!sessionId || !Number.isInteger(addedCount) || addedCount <= 0) return
  const filePath = resolveSafePath(root, QUIZ_HISTORY_REL_PATH)
  await updateFileAtomic(filePath, (raw) => {
    if (raw === null) return `${JSON.stringify({ schemaVersion: 1, sessions: [], attempts: {} }, null, 2)}\n`
    const doc = validateHistoryDoc(JSON.parse(raw))
    const target = doc.sessions.find((s) => s && s.sessionId === sessionId)
    if (target) {
      target.importedMistakesCount = Number(target.importedMistakesCount || 0) + addedCount
    }
    return `${JSON.stringify(doc, null, 2)}\n`
  })
}

/**
 * 渲染中国高等教育自学考试风格 A4 纵向可打印试卷 HTML（解决 P1-01、P2-02、P2-03）。
 */
export function renderPrintableQuizHtml({
  profileTitle = '模拟测验',
  paper,
  answers = null,
  answersMap = null,
  gradedMap = null,
  resultsMap = null,
  mode = 'paper',
}) {
  if (!paper || typeof paper !== 'object' || !Array.isArray(paper.items) || paper.items.length === 0) {
    throw new WorkbenchError('INVALID_INPUT', '试卷题目列表不能为空', 400)
  }
  const effectiveAnswers = answersMap || answers || {}
  const effectiveGraded = resultsMap || gradedMap || {}
  const showAnswer = mode === 'answer'
  const sectionOrder = ['single', 'multiple', 'term', 'short']
  const cnNums = ['一', '二', '三', '四']

  for (let i = 0; i < paper.items.length; i += 1) {
    const it = paper.items[i]
    if (!it || typeof it !== 'object' || Array.isArray(it)) {
      throw new WorkbenchError('INVALID_INPUT', `第 ${i + 1} 题对象无效`, 400)
    }
    if (!QUESTION_TYPES.has(it.type)) {
      throw new WorkbenchError('INVALID_INPUT', `第 ${i + 1} 题包含不支持的题型: ${String(it.type)}`, 400)
    }
    const sc = it.score === undefined ? DEFAULT_QUESTION_SCORE[it.type] : Number(it.score)
    if (!Number.isFinite(sc) || sc <= 0 || sc > 50) {
      throw new WorkbenchError('INVALID_INPUT', `第 ${i + 1} 题分值无效`, 400)
    }
  }

  const grouped = []
  if (paper.source === 'exam_paper') {
    // P1-06: 整套真题原卷按原始连续 section 分组，完整保留原题顺序、大题标题与分值
    for (const it of paper.items) {
      const secLabel = typeof it.section === 'string' && it.section.trim()
        ? it.section.trim()
        : QUESTION_TYPE_LABEL[it.type]
      const last = grouped[grouped.length - 1]
      if (last && last.label === secLabel) {
        last.items.push(it)
      } else {
        grouped.push({ type: it.type, label: secLabel, items: [it], uniformScore: null, subtotal: 0, customTitle: true })
      }
    }
    for (const g of grouped) {
      const scores = g.items.map((it) => roundHalfScore(it.score === undefined ? DEFAULT_QUESTION_SCORE[it.type] : Number(it.score)))
      g.uniformScore = scores.every((s) => s === scores[0]) ? scores[0] : null
      g.subtotal = roundHalfScore(scores.reduce((a, b) => a + b, 0))
    }
  } else {
    for (const type of sectionOrder) {
      const list = paper.items.filter((it) => it.type === type)
      if (list.length > 0) {
        const scores = list.map((it) => roundHalfScore(it.score === undefined ? DEFAULT_QUESTION_SCORE[type] : Number(it.score)))
        const uniformScore = scores.every((s) => s === scores[0]) ? scores[0] : null
        grouped.push({
          type,
          label: QUESTION_TYPE_LABEL[type],
          items: list,
          uniformScore,
          subtotal: roundHalfScore(scores.reduce((a, b) => a + b, 0)),
          customTitle: false,
        })
      }
    }
  }
  const totalScore = roundHalfScore(grouped.reduce((s, g) => s + g.subtotal, 0))
  const dateStr = typeof paper.createdAt === 'string' && paper.createdAt.length >= 10
    ? paper.createdAt.slice(0, 10)
    : formatLocalDate()

  const scoreHeaderCols = grouped
    .map((g, idx) => `<th>${cnNums[idx] || idx + 1}（${escapeHtml(g.subtotal)}分）</th>`)
    .join('')
  const scoreEmptyCols = grouped.map(() => '<td>&nbsp;</td>').join('')

  let globalIndex = 0
  const sectionsHtml = grouped
    .map((g, sIdx) => {
      const scoreDesc = g.uniformScore !== null
        ? `本大题共 ${g.items.length} 小题，每小题 ${escapeHtml(g.uniformScore)} 分，共 ${escapeHtml(g.subtotal)} 分`
        : `本大题共 ${g.items.length} 小题，共 ${escapeHtml(g.subtotal)} 分`
      const titlePrefix = g.customTitle && /^[一二三四五六七八九十\d]+[、.．]/.test(g.label)
        ? escapeHtml(g.label)
        : `${cnNums[sIdx] || sIdx + 1}、${escapeHtml(g.label)}`
      const header = `<div class="sec-title">${titlePrefix}（${scoreDesc}）</div>`
      const qsHtml = g.items
        .map((it) => {
          globalIndex += 1
          const qNo = globalIndex
          const itemScore = roundHalfScore(it.score === undefined ? DEFAULT_QUESTION_SCORE[it.type] : Number(it.score))
          const opts = Array.isArray(it.options) ? it.options : []
          const isShortOpts = opts.length > 0 && opts.every((o) => String(o).length <= 18)
          const optsHtml = opts.length > 0
            ? `<div class="opts ${isShortOpts ? 'opts-grid' : ''}">${opts.map((o) => `<div class="opt">${escapeHtml(o)}</div>`).join('')}</div>`
            : ''
          const linesCount = it.type === 'term' ? 4 : it.type === 'short' ? 6 : 0
          const answerLinesHtml = !showAnswer && linesCount > 0
            ? `<div class="ans-lines">${Array.from({ length: linesCount }).map(() => '<div class="ans-line"></div>').join('')}</div>`
            : ''
          return `<div class="q-item"><div class="q-stem"><span class="q-no">${qNo}.</span> ${escapeHtml(it.stem).replace(/\n/g, '<br>')} <span class="q-score">（${escapeHtml(itemScore)}分）</span></div>${optsHtml}${answerLinesHtml}</div>`
        })
        .join('\n')
      return `<section class="exam-sec">${header}${qsHtml}</section>`
    })
    .join('\n')

  let answerKeyHtml = ''
  if (showAnswer) {
    let aIdx = 0
    const rows = grouped
      .map((g, sIdx) => {
        const itemsRows = g.items
          .map((it) => {
            aIdx += 1
            const ua = effectiveAnswers && Object.hasOwn(effectiveAnswers, it.id) ? effectiveAnswers[it.id] : ''
            const gr = effectiveGraded && Object.hasOwn(effectiveGraded, it.id) ? effectiveGraded[it.id] : null
            let statusTag = ''
            if (gr && typeof gr === 'object') {
              const safeEarned = Number.isFinite(Number(gr.earnedScore)) ? escapeHtml(roundHalfScore(gr.earnedScore)) : '0'
              const safeMax = Number.isFinite(Number(gr.maxScore)) ? escapeHtml(roundHalfScore(gr.maxScore)) : escapeHtml(it.score)
              statusTag = gr.passed === true
                ? `<span class="tag-ok">正确 +${safeEarned}分</span>`
                : `<span class="tag-bad">待巩固 ${safeEarned}/${safeMax}分</span>`
            }
            return `<div class="ak-item">
              <div class="ak-head"><strong>第 ${aIdx} 题</strong>（${escapeHtml(it.tag || g.label)}） ${statusTag}</div>
              ${ua ? `<div class="ak-row"><strong>我的作答：</strong>${escapeHtml(Array.isArray(ua) ? ua.join('') : ua).replace(/\n/g, '<br>')}</div>` : ''}
              <div class="ak-row"><strong>参考答案：</strong>${escapeHtml(it.answer).replace(/\n/g, '<br>')}</div>
              ${it.explanation ? `<div class="ak-row ak-exp"><strong>采分点解析：</strong>${escapeHtml(it.explanation).replace(/\n/g, '<br>')}</div>` : ''}
            </div>`
          })
          .join('\n')
        return `<div class="ak-sec"><div class="sec-title">${cnNums[sIdx] || sIdx + 1}、${escapeHtml(g.label)}</div>${itemsRows}</div>`
      })
      .join('\n')
    answerKeyHtml = `<div class="answer-page"><h2 class="ak-title">参考答案及采分点评分参考</h2>${rows}</div>`
  }

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>${escapeHtml(paper.title || '模拟测验试卷')}</title>
<style>
  @page { size: A4 portrait; margin: 20mm 18mm 20mm 28mm; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 24px 28px 40px 56px; font-family: "Songti SC", "SimSun", "STSong", "Noto Serif CJK SC", "Times New Roman", serif; color: #111827; line-height: 1.75; font-size: 14px; background: #fff; }
  .seal-line { position: fixed; left: 4mm; top: 15mm; bottom: 15mm; width: 10mm; border-right: 1px dashed #6b7280; display: flex; align-items: center; justify-content: center; writing-mode: vertical-rl; letter-spacing: 10px; font-size: 11px; color: #6b7280; user-select: none; }
  .no-print { display: flex; justify-content: flex-end; gap: 8px; margin-bottom: 14px; padding-bottom: 10px; border-bottom: 1px solid #e5e7eb; font-family: -apple-system, BlinkMacSystemFont, sans-serif; }
  .no-print button { padding: 6px 14px; border-radius: 6px; border: 1px solid #4f46e5; background: #4f46e5; color: #fff; cursor: pointer; font-size: 13px; }
  .paper-head { text-align: center; margin-bottom: 14px; }
  .paper-meta { font-size: 12px; color: #4b5563; letter-spacing: 1px; }
  .paper-main-title { font-size: 20px; font-weight: 700; margin: 4px 0; letter-spacing: 2px; }
  .paper-sub-title { font-size: 16px; font-weight: 700; margin: 2px 0 10px; font-family: "Heiti SC", "SimHei", "PingFang SC", sans-serif; }
  .examinee-bar { display: flex; justify-content: space-between; font-size: 13px; border-top: 1.5px solid #111827; border-bottom: 1px solid #111827; padding: 6px 8px; margin-bottom: 12px; }
  .score-table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 12.5px; text-align: center; }
  .score-table th, .score-table td { border: 1px solid #111827; padding: 4px 6px; height: 26px; }
  .sec-title { font-size: 14.5px; font-weight: 700; margin: 14px 0 8px; font-family: "Heiti SC", "SimHei", "PingFang SC", sans-serif; break-after: avoid; page-break-after: avoid; }
  .q-item { margin-bottom: 12px; break-inside: avoid; page-break-inside: avoid; }
  .q-stem, .opt, .ak-row { overflow-wrap: anywhere; word-break: break-word; }
  .q-stem { font-size: 14px; }
  .q-no { font-weight: 700; }
  .q-score { font-size: 12px; color: #4b5563; }
  .opts { margin: 4px 0 0 20px; }
  .opts-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 16px; }
  .opt { margin: 2px 0; }
  .ans-lines { margin: 8px 0 6px 18px; }
  .ans-line { height: 26px; border-bottom: 1px solid #9ca3af; }
  .answer-page { page-break-before: always; break-before: page; margin-top: 24px; }
  .ak-title { text-align: center; font-size: 17px; margin: 0 0 14px; border-bottom: 1.5px solid #111827; padding-bottom: 6px; }
  .ak-item { margin-bottom: 10px; padding: 8px 10px; border: 1px solid #d1d5db; border-radius: 4px; break-inside: avoid; }
  .ak-head { margin-bottom: 4px; }
  .ak-row { font-size: 13px; margin: 2px 0; }
  .ak-exp { color: #374151; }
  .tag-ok { display: inline-block; margin-left: 8px; padding: 1px 6px; border-radius: 4px; background: #dcfce7; color: #166534; font-size: 11.5px; }
  .tag-bad { display: inline-block; margin-left: 8px; padding: 1px 6px; border-radius: 4px; background: #fee2e2; color: #991b1b; font-size: 11.5px; }
  @media print {
    .no-print { display: none !important; }
    body { padding: 0; }
    .seal-line { left: -22mm; }
  }
</style>
</head>
<body>
  <div class="seal-line">密 封 线 内 不 要 答 题</div>
  <div class="no-print">
    <button onclick="window.print()">打印 / 另存为 PDF（A4）</button>
  </div>
  <div class="paper-head">
    <div class="paper-meta">课程代码：${escapeHtml(paper.courseCode || '')} &nbsp;·&nbsp; 满分 ${escapeHtml(totalScore)} 分 &nbsp;·&nbsp; ${showAnswer ? '含参考答案与解析' : '空白作答卷'}</div>
    <div class="paper-main-title">${escapeHtml(profileTitle)}</div>
    <div class="paper-sub-title">${escapeHtml(paper.title || '模拟测验试卷')}</div>
  </div>
  <div class="examinee-bar">
    <span>姓名：__________________</span>
    <span>日期：${escapeHtml(dateStr)}</span>
    <span>用时：________ 分钟</span>
  </div>
  <table class="score-table">
    <tr><th>题号</th>${scoreHeaderCols}<th>总分（${escapeHtml(totalScore)}分）</th></tr>
    <tr><th>得分</th>${scoreEmptyCols}<td>&nbsp;</td></tr>
  </table>
  ${sectionsHtml}
  ${answerKeyHtml}
</body>
</html>`
}
