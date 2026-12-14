import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { readJsonIfExists, updateFileAtomic } from './atomic-fs.js'
import { reviewCardFsrs } from './fsrs.js'
import { assertStrictDate, formatLocalDate } from './schedule.js'
import { initialCardState, isCardDue, reviewCard, sanitizeCardState, sortDueCards } from './sm2.js'
import { assertSafeMarkdownTarget, resolveSafePath, WorkbenchError } from './workspace.js'

export const SM2_STATE_REL_PATH = '.workbench/sm2-state.json'
const CARD_ID_RE = /^[a-f0-9]{16}$/
const RESERVED_LINE_RE = /^(\\|Q\s*[:：]|##\s|#\s)/

export function normalizeQuestion(question) {
  return String(question || '').trim().replace(/\s+/g, ' ')
}

export function computeCardId(courseCode, question) {
  const norm = `${String(courseCode).trim()}\n${normalizeQuestion(question)}`
  return createHash('sha256').update(norm, 'utf8').digest('hex').slice(0, 16)
}

/**
 * 可逆编码多行答案：若非首行以 Q: / Q： / # / ## / \ 开头，则前置反斜杠转义，
 * 防止破坏背诵卡 Markdown 结构（解决 P0-05）。
 */
export function encodeCardAnswer(answer) {
  const lines = String(answer).replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
  return lines
    .map((line, idx) => {
      if (idx === 0) return line
      return RESERVED_LINE_RE.test(line) ? `\\${line}` : line
    })
    .join('\n')
}

function decodeCardAnswerLine(line, isFirstLine) {
  if (isFirstLine) return line
  if (line.startsWith('\\') && RESERVED_LINE_RE.test(line.slice(1))) {
    return line.slice(1)
  }
  return line
}

/**
 * 解析既有背诵卡.md 格式：
 *   ## 标签（模块名）
 *   Q: 问题一句话
 *   A: 答案（可多行，支持转义控制行完整往返）
 */
export function parseCardsMarkdown(markdown, courseCode, courseName = '') {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
  const cards = []
  const seenIds = new Set()

  let currentTag = '未分类'
  let currentQ = null
  let currentALines = []

  const flush = () => {
    if (currentQ === null) return
    const question = currentQ.trim()
    const answer = currentALines
      .map((line, idx) => decodeCardAnswerLine(line, idx === 0))
      .join('\n')
      .trim()
    if (question) {
      const cardId = computeCardId(courseCode, question)
      if (!seenIds.has(cardId)) {
        seenIds.add(cardId)
        cards.push({
          cardId,
          courseCode,
          courseName,
          tag: currentTag,
          question,
          answer,
        })
      }
    }
    currentQ = null
    currentALines = []
  }

  for (const line of lines) {
    const headingMatch = line.match(/^##\s+(.+?)\s*$/)
    if (headingMatch) {
      flush()
      currentTag = headingMatch[1].trim() || '未分类'
      continue
    }

    const qMatch = line.match(/^Q\s*[:：]\s*(.*)$/)
    if (qMatch) {
      flush()
      currentQ = qMatch[1]
      currentALines = []
      continue
    }

    const aMatch = line.match(/^A\s*[:：]\s*(.*)$/)
    if (aMatch && currentQ !== null && currentALines.length === 0) {
      currentALines.push(aMatch[1])
      continue
    }

    if (currentQ !== null && currentALines.length > 0) {
      if (line.startsWith('# ')) {
        flush()
      } else {
        currentALines.push(line)
      }
    }
  }
  flush()
  return cards
}

export async function readSm2State(root) {
  const filePath = resolveSafePath(root, SM2_STATE_REL_PATH)
  const data = await readJsonIfExists(filePath)
  if (!data) return { schemaVersion: 1, cards: {}, warnings: [] }
  if (typeof data !== 'object' || Array.isArray(data) || !data.cards || typeof data.cards !== 'object' || Array.isArray(data.cards)) {
    return { schemaVersion: 1, cards: {}, warnings: ['SM-2 状态文件结构异常，已回退为空状态展示（未覆盖原文件）'] }
  }
  return { schemaVersion: 1, cards: data.cards, warnings: [] }
}

export async function loadAllCards(root, profile, todayStr = formatLocalDate()) {
  assertStrictDate(todayStr, 'todayStr')
  const sm2Bundle = await readSm2State(root)
  const allCards = []
  const warnings = [...sm2Bundle.warnings]

  for (const course of profile.courses || []) {
    if (!course.cardsFile) continue
    let raw = null
    try {
      const cardPath = assertSafeMarkdownTarget(root, course.cardsFile, `课程 ${course.code} 背诵卡文件`)
      raw = await readFile(cardPath, 'utf8')
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        continue
      }
      warnings.push(`读取 ${course.code} 背诵卡失败: ${err.message}`)
      continue
    }
    const parsed = parseCardsMarkdown(raw, course.code, course.name)
    for (const card of parsed) {
      const rawEntry = Object.hasOwn(sm2Bundle.cards, card.cardId) ? sm2Bundle.cards[card.cardId] : null
      const { state, corrupted } = rawEntry
        ? sanitizeCardState(rawEntry, todayStr)
        : { state: initialCardState(todayStr), corrupted: false }
      if (corrupted) {
        warnings.push(`卡片 ${card.cardId} 的 SM-2 状态异常，已按到期处理`)
      }
      const due = isCardDue(state, todayStr)
      allCards.push({
        ...card,
        sm2: state,
        isDue: due,
        isNew: !state.lastReviewedAt,
      })
    }
  }

  return { cards: allCards, warnings }
}

export async function getDueCards(root, profile, options = {}) {
  const todayStr = assertStrictDate(options.todayStr || formatLocalDate(), 'date')
  const { cards, warnings } = await loadAllCards(root, profile, todayStr)
  let courseFiltered = cards

  if (options.course) {
    courseFiltered = cards.filter((c) => c.courseCode === options.course)
  }

  if (options.tag) {
    const cleanTag = String(options.tag).trim()
    if (cleanTag) {
      courseFiltered = courseFiltered.filter((c) => c.tag === cleanTag)
    }
  }

  const dueFiltered = options.includeAll ? courseFiltered : courseFiltered.filter((c) => c.isDue)
  const sorted = sortDueCards(dueFiltered, todayStr)
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? Math.min(options.limit, 200) : 50

  return {
    today: todayStr,
    totalCards: courseFiltered.length,
    dueCount: courseFiltered.filter((c) => c.isDue).length,
    globalTotalCards: cards.length,
    globalDueCount: cards.filter((c) => c.isDue).length,
    matchedCount: sorted.length,
    items: sorted.slice(0, limit),
    warnings,
  }
}

export async function submitCardReview(root, profile, cardId, quality, todayStr = formatLocalDate()) {
  assertStrictDate(todayStr, 'date')
  if (typeof cardId !== 'string' || !CARD_ID_RE.test(cardId)) {
    throw new WorkbenchError('INVALID_INPUT', 'cardId 格式无效', 400)
  }
  if (typeof quality !== 'number' || !Number.isInteger(quality) || quality < 0 || quality > 5) {
    throw new WorkbenchError('INVALID_QUALITY', 'SM-2 评分必须为 0..5 的整数', 400)
  }

  const { cards } = await loadAllCards(root, profile, todayStr)
  if (!cards.some((c) => c.cardId === cardId)) {
    throw new WorkbenchError('CARD_NOT_FOUND', `未找到背诵卡: ${cardId}`, 404)
  }

  const engine = profile.reviewEngine === 'fsrs' ? 'fsrs' : 'sm2'
  const filePath = resolveSafePath(root, SM2_STATE_REL_PATH)
  let updated = null
  await updateFileAtomic(filePath, (raw) => {
    const parsed = raw ? JSON.parse(raw) : { schemaVersion: 1, cards: {} }
    const cardsMap = parsed && typeof parsed.cards === 'object' && !Array.isArray(parsed.cards) ? parsed.cards : {}
    const prev = Object.hasOwn(cardsMap, cardId) ? cardsMap[cardId] : null
    const next = engine === 'fsrs'
      ? reviewCardFsrs(prev, quality, todayStr)
      : reviewCard(prev, quality, todayStr)
    cardsMap[cardId] = next
    updated = next
    return `${JSON.stringify({ schemaVersion: 1, cards: cardsMap }, null, 2)}\n`
  })
  return { cardId, engine, sm2: updated }
}

/**
 * 新增背诵卡：
 * - 严格类型校验 + 安全目标文件校验
 * - 可逆转义保留控制行（P0-05）
 * - 写入前对候选完整文件做重解析往返验证（确保旧卡不变、新卡恰 +1、问答完整一致）
 */
export async function createCard(root, profile, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new WorkbenchError('INVALID_INPUT', '卡片参数必须为对象', 400)
  }
  if (typeof input.courseCode !== 'string' || !input.courseCode.trim()) {
    throw new WorkbenchError('INVALID_INPUT', '请选择科目', 400)
  }
  if (input.tag !== undefined && typeof input.tag !== 'string') {
    throw new WorkbenchError('INVALID_INPUT', 'tag 必须为字符串', 400)
  }
  if (typeof input.question !== 'string' || !input.question.trim()) {
    throw new WorkbenchError('INVALID_INPUT', '问题不能为空', 400)
  }
  if (typeof input.answer !== 'string' || !input.answer.trim()) {
    throw new WorkbenchError('INVALID_INPUT', '答案不能为空', 400)
  }

  const courseCode = input.courseCode.trim()
  const tag = (input.tag === undefined ? '工作台新增' : input.tag).trim().replace(/\r?\n/g, ' ') || '工作台新增'
  const question = input.question.trim().replace(/\r?\n/g, ' ')
  const answer = input.answer.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()

  if (question.length > 4000) throw new WorkbenchError('INVALID_INPUT', '问题不能超过 4000 字', 400)
  if (answer.length > 4000) throw new WorkbenchError('INVALID_INPUT', '答案不能超过 4000 字', 400)
  if (tag.length > 200) throw new WorkbenchError('INVALID_INPUT', '标签不能超过 200 字', 400)

  const course = (profile.courses || []).find((c) => c.code === courseCode)
  if (!course || !course.cardsFile) {
    throw new WorkbenchError('COURSE_NOT_FOUND', `未找到科目 ${courseCode} 或未配置 cardsFile`, 404)
  }

  const cardId = computeCardId(courseCode, question)
  const filePath = assertSafeMarkdownTarget(root, course.cardsFile, `课程 ${course.code} 背诵卡文件`)

  await updateFileAtomic(filePath, (raw) => {
    const existingText = raw ?? `# ${course.code} ${course.name} · 背诵卡\n`
    const existingCards = parseCardsMarkdown(existingText, course.code, course.name)
    if (existingCards.some((c) => c.cardId === cardId)) {
      throw new WorkbenchError('DUPLICATE_CARD', '该科目已存在相同问题的背诵卡', 409)
    }

    const encodedAnswer = encodeCardAnswer(answer)
    const separator = existingText.endsWith('\n') ? (existingText.endsWith('\n\n') ? '' : '\n') : '\n\n'
    const block = `## ${tag}\nQ: ${question}\nA: ${encodedAnswer}\n`
    const candidate = `${existingText}${separator}${block}`

    // 写入前重解析往返验证，防止任何结构截断或额外生成卡片
    const reparsed = parseCardsMarkdown(candidate, course.code, course.name)
    const inserted = reparsed.find((c) => c.cardId === cardId)
    if (reparsed.length !== existingCards.length + 1 || !inserted || inserted.answer !== answer) {
      throw new WorkbenchError('SERIALIZATION_MISMATCH', '卡片内容序列化往返校验失败，已取消写入', 400)
    }

    return candidate
  })

  return {
    cardId,
    courseCode: course.code,
    courseName: course.name,
    tag,
    question,
    answer,
    sm2: initialCardState(),
    isDue: true,
    isNew: true,
  }
}

/**
 * 批量导入 Q:/A: 文本（适合粘贴 AI 拆好的多张原子背诵卡），单次写锁原子追加并自动去重。
 */
export async function batchCreateCards(root, profile, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new WorkbenchError('INVALID_INPUT', '批量导入参数必须为对象', 400)
  }
  if (typeof input.courseCode !== 'string' || !input.courseCode.trim()) {
    throw new WorkbenchError('INVALID_INPUT', '请选择科目', 400)
  }
  if (typeof input.rawText !== 'string' || !input.rawText.trim()) {
    throw new WorkbenchError('INVALID_INPUT', '请粘贴包含 Q: 和 A: 的卡片文本', 400)
  }
  if (input.rawText.length > 100_000) {
    throw new WorkbenchError('INVALID_INPUT', '批量导入文本超过 100,000 字上限', 400)
  }
  const defaultTag = typeof input.defaultTag === 'string' && input.defaultTag.trim()
    ? input.defaultTag.trim().replace(/\r?\n/g, ' ').slice(0, 200)
    : '批量导入'

  const courseCode = input.courseCode.trim()
  const course = (profile.courses || []).find((c) => c.code === courseCode)
  if (!course || !course.cardsFile) {
    throw new WorkbenchError('COURSE_NOT_FOUND', `未找到科目 ${courseCode} 或未配置 cardsFile`, 404)
  }

  const parsedInput = parseCardsMarkdown(`## ${defaultTag}\n${input.rawText}`, course.code, course.name)
    .filter((c) => c.question && c.answer)
  if (parsedInput.length === 0) {
    throw new WorkbenchError('INVALID_INPUT', '未解析到有效的 Q: / A: 卡片，请检查格式', 400)
  }
  if (parsedInput.length > 50) {
    throw new WorkbenchError('INVALID_INPUT', '单次最多批量导入 50 张背诵卡', 400)
  }

  const filePath = assertSafeMarkdownTarget(root, course.cardsFile, `课程 ${course.code} 背诵卡文件`)
  const added = []
  let skipped = 0

  await updateFileAtomic(filePath, (raw) => {
    const existingText = raw ?? `# ${course.code} ${course.name} · 背诵卡\n`
    const existingCards = parseCardsMarkdown(existingText, course.code, course.name)
    const existingIds = new Set(existingCards.map((c) => c.cardId))

    const toAppend = []
    for (const item of parsedInput) {
      if (existingIds.has(item.cardId)) {
        skipped += 1
        continue
      }
      existingIds.add(item.cardId)
      const safeTag = item.tag || defaultTag
      const safeQ = item.question.replace(/\r?\n/g, ' ').slice(0, 4000)
      const safeA = item.answer.slice(0, 4000)
      toAppend.push(`## ${safeTag}\nQ: ${safeQ}\nA: ${encodeCardAnswer(safeA)}\n`)
      added.push(item)
    }

    if (toAppend.length === 0) return existingText
    const separator = existingText.endsWith('\n') ? (existingText.endsWith('\n\n') ? '' : '\n') : '\n\n'
    const candidate = `${existingText}${separator}${toAppend.join('\n')}`

    const reparsed = parseCardsMarkdown(candidate, course.code, course.name)
    if (reparsed.length !== existingCards.length + added.length) {
      throw new WorkbenchError('SERIALIZATION_MISMATCH', '批量卡片序列化往返校验失败，已取消写入', 400)
    }
    return candidate
  })

  return { addedCount: added.length, skippedCount: skipped, cards: added }
}
