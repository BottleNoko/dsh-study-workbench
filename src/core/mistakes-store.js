import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { readJsonIfExists, updateFileAtomic, withFileLock } from './atomic-fs.js'
import { createCard } from './cards-store.js'
import { assertStrictDate, formatLocalDate } from './schedule.js'
import { assertSafeMarkdownTarget, resolveSafePath, WorkbenchError } from './workspace.js'

export const MISTAKES_META_REL_PATH = '.workbench/mistakes-meta.json'
const MISTAKES_OP_LOCK_REL_PATH = '.workbench/mistakes-op.lock'
const ALLOWED_STATUS = new Set(['pending', 'reviewing', 'mastered'])
const MISTAKE_ID_RE = /^[a-f0-9]{16}(?:_\d+)?$/

const TABLE_HEADER_BLOCK = `| 日期 | 课程 | 题型 | 题目 / 考点 | 我的答案（错在哪） | 正确答案 / 采分点 | 失分原因 | 复习次数 |
|---|---|---|---|---|---|---|---|
`

const DEFAULT_MISTAKES_HEADER = `# 错题本

> 只追加、不覆盖。每行一题；周日复盘按“失分原因”分类统计。

${TABLE_HEADER_BLOCK}`

export function computeMistakeId(date, course, topic) {
  const norm = `${String(date || '').trim()}|${String(course || '').trim()}|${String(topic || '').trim().replace(/\s+/g, ' ')}`
  return createHash('sha256').update(norm, 'utf8').digest('hex').slice(0, 16)
}

/**
 * 可逆 Markdown 表格单元格编码（解决 P1-08）：
 * 1. 统一 CRLF/CR 为 LF
 * 2. 转义字面量 <br> 为 &lt;br&gt;
 * 3. 转义反斜杠与管道符
 * 4. 换行编为 <br>
 */
export function escapeTableCell(val) {
  return String(val ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim()
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/<br\s*\/?>/gi, '&lt;br&gt;')
    .replace(/\n/g, '<br>')
}

function unescapeTableCell(val) {
  return String(val ?? '')
    .trim()
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/&lt;br&gt;/gi, '<br>')
    .replace(/\\\|/g, '|')
    .replace(/\\\\/g, '\\')
}

/**
 * 按 Markdown 表格行切分单元格，正确保留转义管道符 `\|` 与 `\\`。
 */
function splitMarkdownRow(line) {
  let trimmed = line.trim()
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return null
  trimmed = trimmed.slice(1, -1)

  const cells = []
  let buf = ''
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] === '\\' && i + 1 < trimmed.length && (trimmed[i + 1] === '|' || trimmed[i + 1] === '\\')) {
      buf += trimmed[i] + trimmed[i + 1]
      i += 1
    } else if (trimmed[i] === '|') {
      cells.push(buf)
      buf = ''
    } else {
      buf += trimmed[i]
    }
  }
  cells.push(buf)
  return cells
}

function isSeparatorRow(cells) {
  return cells.every((c) => /^:?-+:?$/.test(c.trim()))
}

function parseReviewCount(raw) {
  const m = String(raw || '').match(/\d+/)
  return m ? Number(m[0]) : 1
}

function parseTopicAndOriginalQuestion(rawCell) {
  const text = unescapeTableCell(rawCell)
  const idx = text.indexOf('\n【原题】')
  if (text.startsWith('【考点】') && idx !== -1) {
    return {
      topic: text.slice(4, idx).trim(),
      originalQuestion: text.slice(idx + 5).trim(),
    }
  }
  return { topic: text, originalQuestion: '' }
}

function formatTopicCell(topic, originalQuestion) {
  const cleanTopic = String(topic || '').trim().replace(/\r?\n/g, ' ')
  const cleanOrig = String(originalQuestion || '').trim()
  if (!cleanOrig) return escapeTableCell(cleanTopic)
  return escapeTableCell(`【考点】${cleanTopic}\n【原题】${cleanOrig}`)
}

/**
 * 兼容解析 03-真题与错题/错题本.md 的 8 列 Markdown 表格，
 * 自动跳过表头、分隔行以及混合的非表格段落（如空行、## 标题、待办列表）。
 */
export function parseMistakesMarkdown(markdown) {
  return parseMistakesMarkdownWithLines(markdown).map(({ lineStart: _ls, lineEnd: _le, contentEnd: _ce, eol: _eol, rawReviewCell: _r, ...rest }) => rest)
}

function parseMistakesMarkdownWithLines(markdown) {
  const src = String(markdown || '')
  const items = []
  const seenCount = new Map()

  let pos = 0
  while (pos < src.length) {
    let end = pos
    while (end < src.length && src[end] !== '\n' && src[end] !== '\r') end += 1
    let eolLen = 0
    if (src[end] === '\r' && src[end + 1] === '\n') eolLen = 2
    else if (src[end] === '\n' || src[end] === '\r') eolLen = 1
    const line = src.slice(pos, end)
    const lineStart = pos
    const contentEnd = end
    const lineEnd = end + eolLen
    const eol = src.slice(end, lineEnd)
    pos = lineEnd

    const cells = splitMarkdownRow(line)
    if (!cells || cells.length !== 8) continue
    if (isSeparatorRow(cells)) continue

    const c0 = cells[0].trim()
    if (c0 === '日期' || !/^\d{4}-\d{2}-\d{2}$/.test(c0)) continue

    const date = c0
    const course = unescapeTableCell(cells[1])
    const questionType = unescapeTableCell(cells[2])
    const { topic, originalQuestion } = parseTopicAndOriginalQuestion(cells[3])
    const myAnswer = unescapeTableCell(cells[4])
    const standardAnswer = unescapeTableCell(cells[5])
    const reason = unescapeTableCell(cells[6])
    const reviewCount = parseReviewCount(cells[7])

    const baseId = computeMistakeId(date, course, topic)
    const dupIdx = seenCount.get(baseId) || 0
    seenCount.set(baseId, dupIdx + 1)
    const mistakeId = dupIdx === 0 ? baseId : `${baseId}_${dupIdx}`
    const fingerprint = createHash('sha256').update(line.trim(), 'utf8').digest('hex').slice(0, 12)

    items.push({
      lineStart,
      contentEnd,
      lineEnd,
      eol,
      rawReviewCell: cells[7].trim() || String(reviewCount),
      mistakeId,
      fingerprint,
      date,
      course,
      questionType,
      topic,
      originalQuestion,
      myAnswer,
      standardAnswer,
      reason,
      reviewCount,
    })
  }

  return items
}

export async function readMistakesMeta(root) {
  const filePath = resolveSafePath(root, MISTAKES_META_REL_PATH)
  const data = await readJsonIfExists(filePath)
  if (!data) return { schemaVersion: 1, items: {}, warnings: [] }
  if (typeof data !== 'object' || Array.isArray(data) || !data.items || typeof data.items !== 'object' || Array.isArray(data.items)) {
    return { schemaVersion: 1, items: {}, warnings: ['错题元数据文件结构异常，已回退为空叠加状态展示'] }
  }
  return { schemaVersion: 1, items: data.items, warnings: [] }
}

/** 优先精确匹配课程代码，避免模糊误匹配（解决 P1-12） */
export function inferCourseCode(courseLabel, profile) {
  const label = String(courseLabel || '').trim()
  const courses = profile.courses || []
  const codeMatches = courses.filter((c) => c.code && label.includes(c.code))
  if (codeMatches.length === 1) return codeMatches[0].code
  const nameMatches = courses.filter((c) => c.name && label.includes(c.name))
  if (nameMatches.length === 1) return nameMatches[0].code
  return ''
}

export async function loadMistakes(root, profile, filters = {}) {
  const relFile = profile.paths?.mistakesFile || '03-真题与错题/错题本.md'
  const warnings = []

  let raw = ''
  try {
    const filePath = assertSafeMarkdownTarget(root, relFile, '错题本文件')
    raw = await readFile(filePath, 'utf8')
  } catch (err) {
    if (!err || err.code !== 'ENOENT') {
      warnings.push(`读取错题本失败: ${err.message}`)
    }
  }

  const meta = await readMistakesMeta(root)
  warnings.push(...meta.warnings)

  const parsed = parseMistakesMarkdown(raw).map((item) => {
    const overlay = Object.hasOwn(meta.items, item.mistakeId) ? meta.items[item.mistakeId] : {}
    const status = ALLOWED_STATUS.has(overlay.status) ? overlay.status : 'pending'
    return {
      ...item,
      courseCode: inferCourseCode(item.course, profile),
      status,
      reviewCount: Number.isInteger(overlay.reviewCount) ? Math.max(item.reviewCount, overlay.reviewCount) : item.reviewCount,
      lastReviewedAt: typeof overlay.lastReviewedAt === 'string' ? overlay.lastReviewedAt : null,
      convertedCardId: typeof overlay.convertedCardId === 'string' ? overlay.convertedCardId : null,
    }
  })

  parsed.sort((a, b) => b.date.localeCompare(a.date))

  let filtered = parsed
  if (filters.course) {
    const target = String(filters.course).trim()
    filtered = filtered.filter((m) => m.courseCode === target || m.course.includes(target))
  }
  if (filters.status) {
    if (!ALLOWED_STATUS.has(filters.status)) {
      throw new WorkbenchError('INVALID_STATUS', `无效错题状态筛选: ${filters.status}`, 400)
    }
    filtered = filtered.filter((m) => m.status === filters.status)
  }
  if (filters.questionType) {
    const qt = String(filters.questionType).trim()
    filtered = filtered.filter((m) => m.questionType.includes(qt))
  }
  if (filters.q) {
    const kw = String(filters.q).trim().toLowerCase()
    filtered = filtered.filter((m) =>
      `${m.course} ${m.questionType} ${m.topic} ${m.originalQuestion} ${m.myAnswer} ${m.standardAnswer} ${m.reason}`.toLowerCase().includes(kw),
    )
  }

  const summary = {
    total: parsed.length,
    pending: parsed.filter((m) => m.status === 'pending').length,
    reviewing: parsed.filter((m) => m.status === 'reviewing').length,
    mastered: parsed.filter((m) => m.status === 'mastered').length,
  }

  return { items: filtered, allItems: parsed, summary, warnings }
}

function endsWithValidTableRow(content) {
  const lines = String(content).replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i].trim()
    if (!line) continue
    const cells = splitMarkdownRow(line)
    return Boolean(cells && cells.length === 8)
  }
  return false
}

function assertOptionalString(val, field, maxLen) {
  if (val === undefined) return ''
  if (typeof val !== 'string') {
    throw new WorkbenchError('INVALID_INPUT', `${field} 必须为字符串`, 400)
  }
  const trimmed = val.trim()
  if (trimmed.length > maxLen) {
    throw new WorkbenchError('INVALID_INPUT', `${field} 不能超过 ${maxLen} 字`, 400)
  }
  return trimmed
}

/**
 * 安全追加一条错题至 错题本.md 末尾：
 * - 严格类型校验 + 日期校验
 * - 若文件末尾不在合法 8 列表格区，自动补独立表头区块（保留原有内容字节级前缀）
 * - 锁内计算与重读完全一致的 mistakeId（解决 P1-02）
 */
export async function createMistake(root, profile, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new WorkbenchError('INVALID_INPUT', '错题参数必须为对象', 400)
  }
  const date = input.date === undefined ? formatLocalDate() : assertStrictDate(input.date, 'date')
  const course = assertOptionalString(input.course, 'course', 200)
  const questionType = assertOptionalString(input.questionType, 'questionType', 100) || '自测'
  const topic = assertOptionalString(input.topic, 'topic', 1000).replace(/\r?\n/g, ' ')
  const originalQuestion = assertOptionalString(input.originalQuestion, 'originalQuestion', 4000)
  const myAnswer = assertOptionalString(input.myAnswer, 'myAnswer', 4000) || '未作答'
  const standardAnswer = assertOptionalString(input.standardAnswer, 'standardAnswer', 4000)
  const reason = assertOptionalString(input.reason, 'reason', 1000) || '待复盘'

  if (!course) throw new WorkbenchError('INVALID_INPUT', '课程不能为空', 400)
  if (!topic) throw new WorkbenchError('INVALID_INPUT', '题目/考点不能为空', 400)
  if (!standardAnswer) throw new WorkbenchError('INVALID_INPUT', '正确答案/采分点不能为空', 400)

  const row = `| ${date} | ${escapeTableCell(course)} | ${escapeTableCell(questionType)} | ${formatTopicCell(topic, originalQuestion)} | ${escapeTableCell(myAnswer)} | ${escapeTableCell(standardAnswer)} | ${escapeTableCell(reason)} | 1 |\n`

  const relFile = profile.paths?.mistakesFile || '03-真题与错题/错题本.md'
  const filePath = assertSafeMarkdownTarget(root, relFile, '错题本文件')

  let assignedId = ''
  await updateFileAtomic(filePath, (raw) => {
    const base = raw === null ? DEFAULT_MISTAKES_HEADER : raw
    const existing = parseMistakesMarkdown(base)
    const baseId = computeMistakeId(date, course, topic)
    const dupCount = existing.filter((m) => m.mistakeId === baseId || m.mistakeId.startsWith(`${baseId}_`)).length
    assignedId = dupCount === 0 ? baseId : `${baseId}_${dupCount}`

    if (raw === null) {
      return `${DEFAULT_MISTAKES_HEADER}${row}`
    }
    const prefix = base.endsWith('\n') ? '' : '\n'
    if (endsWithValidTableRow(base)) {
      return `${base}${prefix}${row}`
    }
    return `${base}${prefix}\n${TABLE_HEADER_BLOCK}${row}`
  })

  return {
    mistakeId: assignedId,
    date,
    course,
    courseCode: inferCourseCode(course, profile),
    questionType,
    topic,
    originalQuestion,
    myAnswer,
    standardAnswer,
    reason,
    reviewCount: 1,
    status: 'pending',
    convertedCardId: null,
  }
}

/**
 * 在单一跨进程写锁内完成读取、业务去重与批量安全追加（解决 P1-02 / P1-03）。
 */
export async function batchCreateMistakesDedup(root, profile, payloads) {
  if (!Array.isArray(payloads) || payloads.length === 0 || payloads.length > 80) {
    throw new WorkbenchError('INVALID_INPUT', 'items 必须为 1..80 道错题数组', 400)
  }

  const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ')
  const validated = []
  const failedItems = []

  for (let i = 0; i < payloads.length; i += 1) {
    const input = payloads[i]
    try {
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw new WorkbenchError('INVALID_INPUT', '错题参数必须为对象', 400)
      }
      const date = input.date === undefined ? formatLocalDate() : assertStrictDate(input.date, 'date')
      const course = assertOptionalString(input.course, 'course', 200)
      const questionType = assertOptionalString(input.questionType, 'questionType', 100) || '自测'
      const topic = assertOptionalString(input.topic, 'topic', 1000).replace(/\r?\n/g, ' ')
      const originalQuestion = assertOptionalString(input.originalQuestion, 'originalQuestion', 4000)
      const myAnswer = assertOptionalString(input.myAnswer, 'myAnswer', 4000) || '未作答'
      const standardAnswer = assertOptionalString(input.standardAnswer, 'standardAnswer', 4000)
      const reason = assertOptionalString(input.reason, 'reason', 1000) || '待复盘'
      const sourceMistakeId = typeof input.sourceMistakeId === 'string' ? input.sourceMistakeId.trim() : ''

      if (!course) throw new WorkbenchError('INVALID_INPUT', '课程不能为空', 400)
      if (!topic) throw new WorkbenchError('INVALID_INPUT', '题目/考点不能为空', 400)
      if (!standardAnswer) throw new WorkbenchError('INVALID_INPUT', '正确答案/采分点不能为空', 400)

      validated.push({
        index: i,
        date,
        course,
        questionType,
        topic,
        originalQuestion,
        myAnswer,
        standardAnswer,
        reason,
        sourceMistakeId,
        dedupKey: `${norm(course)}|${norm(topic)}|${norm(originalQuestion)}`,
        row: `| ${date} | ${escapeTableCell(course)} | ${escapeTableCell(questionType)} | ${formatTopicCell(topic, originalQuestion)} | ${escapeTableCell(myAnswer)} | ${escapeTableCell(standardAnswer)} | ${escapeTableCell(reason)} | 1 |\n`,
      })
    } catch (err) {
      failedItems.push({ index: i, message: err instanceof Error ? err.message : '输入无效' })
    }
  }

  if (validated.length === 0) {
    return { addedCount: 0, skippedCount: 0, failedCount: failedItems.length, failedItems }
  }

  const relFile = profile.paths?.mistakesFile || '03-真题与错题/错题本.md'
  const filePath = assertSafeMarkdownTarget(root, relFile, '错题本文件')
  const metaPath = resolveSafePath(root, MISTAKES_META_REL_PATH)
  const metaData = await readJsonIfExists(metaPath)
  const metaItems = metaData && typeof metaData === 'object' && metaData.items && typeof metaData.items === 'object' ? metaData.items : {}

  let addedCount = 0
  let skippedCount = 0

  await updateFileAtomic(filePath, (raw) => {
    const base = raw === null ? DEFAULT_MISTAKES_HEADER : raw
    const existing = parseMistakesMarkdown(base)
    const activeIds = new Set()
    const activeKeys = new Set()
    for (const m of existing) {
      const overlay = Object.hasOwn(metaItems, m.mistakeId) ? metaItems[m.mistakeId] : null
      const status = overlay?.status || 'pending'
      if (status === 'mastered') continue
      activeIds.add(m.mistakeId)
      activeKeys.add(`${norm(m.course)}|${norm(m.topic)}|${norm(m.originalQuestion)}`)
    }

    const rowsToAppend = []
    for (const item of validated) {
      if ((item.sourceMistakeId && activeIds.has(item.sourceMistakeId)) || activeKeys.has(item.dedupKey)) {
        skippedCount += 1
        continue
      }
      activeKeys.add(item.dedupKey)
      if (item.sourceMistakeId) activeIds.add(item.sourceMistakeId)
      rowsToAppend.push(item.row)
      addedCount += 1
    }

    if (rowsToAppend.length === 0) return base
    const joined = rowsToAppend.join('')
    if (raw === null) {
      return `${DEFAULT_MISTAKES_HEADER}${joined}`
    }
    const prefix = base.endsWith('\n') ? '' : '\n'
    if (endsWithValidTableRow(base)) {
      return `${base}${prefix}${joined}`
    }
    return `${base}${prefix}\n${TABLE_HEADER_BLOCK}${joined}`
  })

  return {
    addedCount,
    skippedCount,
    failedCount: failedItems.length,
    failedItems,
  }
}

export async function updateMistakeStatus(root, profile, mistakeId, status, incrementReview = false) {
  if (typeof mistakeId !== 'string' || !MISTAKE_ID_RE.test(mistakeId)) {
    throw new WorkbenchError('INVALID_INPUT', 'mistakeId 格式无效', 400)
  }
  if (typeof status !== 'string' || !ALLOWED_STATUS.has(status)) {
    throw new WorkbenchError('INVALID_STATUS', `无效状态: ${status}`, 400)
  }
  if (typeof incrementReview !== 'boolean') {
    throw new WorkbenchError('INVALID_INPUT', 'incrementReview 必须为布尔值', 400)
  }

  const opLockPath = resolveSafePath(root, MISTAKES_OP_LOCK_REL_PATH)
  return withFileLock(opLockPath, async () => {
    const { allItems } = await loadMistakes(root, profile)
    const target = allItems.find((m) => m.mistakeId === mistakeId)
    if (!target) {
      throw new WorkbenchError('MISTAKE_NOT_FOUND', `未找到错题: ${mistakeId}`, 404)
    }

    const filePath = resolveSafePath(root, MISTAKES_META_REL_PATH)
    let updated = null
    await updateFileAtomic(filePath, (raw) => {
      const parsed = raw ? JSON.parse(raw) : { schemaVersion: 1, items: {} }
      const itemsMap = parsed && typeof parsed.items === 'object' && !Array.isArray(parsed.items) ? parsed.items : {}
      const prev = Object.hasOwn(itemsMap, mistakeId) ? itemsMap[mistakeId] : {}
      const effectiveCount = Math.max(target.reviewCount, Number.isInteger(prev.reviewCount) ? prev.reviewCount : 0)
      const nextCount = incrementReview ? effectiveCount + 1 : effectiveCount
      updated = {
        ...prev,
        status,
        reviewCount: nextCount,
        lastReviewedAt: new Date().toISOString(),
      }
      itemsMap[mistakeId] = updated
      return `${JSON.stringify({ schemaVersion: 1, items: itemsMap }, null, 2)}\n`
    })

    return { mistakeId, ...updated }
  })
}

export async function convertMistakeToCard(root, profile, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new WorkbenchError('INVALID_INPUT', '参数必须为对象', 400)
  }
  const mistakeId = typeof input.mistakeId === 'string' ? input.mistakeId.trim() : ''
  if (!MISTAKE_ID_RE.test(mistakeId)) {
    throw new WorkbenchError('INVALID_INPUT', 'mistakeId 格式无效', 400)
  }

  const { allItems } = await loadMistakes(root, profile)
  const mistake = allItems.find((m) => m.mistakeId === mistakeId)
  if (!mistake) {
    throw new WorkbenchError('MISTAKE_NOT_FOUND', `未找到错题: ${mistakeId}`, 404)
  }

  // 幂等保护：若已成功转化过背诵卡，直接返回一致结果（解决 P1-04）
  if (mistake.convertedCardId) {
    return {
      mistakeId,
      alreadyConverted: true,
      card: { cardId: mistake.convertedCardId, courseCode: mistake.courseCode },
    }
  }

  const courseCode = input.courseCode !== undefined
    ? (typeof input.courseCode === 'string' ? input.courseCode.trim() : '')
    : mistake.courseCode
  if (!courseCode) {
    throw new WorkbenchError('INVALID_INPUT', '无法自动推断科目代码，请手动指定 courseCode', 400)
  }
  const tag = input.tag !== undefined ? assertOptionalString(input.tag, 'tag', 200) : `错题转化·${mistake.questionType}`
  const question = input.question !== undefined
    ? assertOptionalString(input.question, 'question', 4000)
    : (mistake.originalQuestion ? `${mistake.topic}：${mistake.originalQuestion.split('\n')[0]}` : mistake.topic)
  const answer = input.answer !== undefined
    ? assertOptionalString(input.answer, 'answer', 4000)
    : mistake.standardAnswer

  const card = await createCard(root, profile, { courseCode, tag, question, answer })

  const filePath = resolveSafePath(root, MISTAKES_META_REL_PATH)
  await updateFileAtomic(filePath, (raw) => {
    const parsed = raw ? JSON.parse(raw) : { schemaVersion: 1, items: {} }
    const itemsMap = parsed && typeof parsed.items === 'object' && !Array.isArray(parsed.items) ? parsed.items : {}
    const prev = Object.hasOwn(itemsMap, mistakeId) ? itemsMap[mistakeId] : { status: 'pending', reviewCount: mistake.reviewCount }
    itemsMap[mistakeId] = {
      ...prev,
      convertedCardId: card.cardId,
      lastReviewedAt: new Date().toISOString(),
    }
    return `${JSON.stringify({ schemaVersion: 1, items: itemsMap }, null, 2)}\n`
  })

  return { mistakeId, alreadyConverted: false, card }
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * 导出零依赖可打印错题集 HTML（支持浏览器直接 Cmd+P 打印/另存为 PDF）：
 * - mode = 'practice'（仅题干重做卷，隐藏答案）
 * - mode = 'review'（完整解析背诵版）
 */
export function renderPrintableMistakesHtml({ profileTitle, items, mode = 'review', exportedAt = formatLocalDate() }) {
  const isPractice = mode === 'practice'
  const subtitle = isPractice ? '重做练习卷（已隐藏答案）' : '完整采分点解析版'
  const cardsHtml = items.length === 0
    ? '<p class="empty">当前筛选条件下暂无错题。</p>'
    : items
        .map(
          (m, idx) => `
      <article class="item">
        <div class="meta">
          <span class="badge">#${idx + 1}</span>
          <span class="badge">${escapeHtml(m.course)}</span>
          <span class="badge">${escapeHtml(m.questionType)}</span>
          <span class="date">${escapeHtml(m.date)} · 复习 ${m.reviewCount} 次</span>
        </div>
        <h3>${escapeHtml(m.topic)}</h3>
        ${m.originalQuestion ? `<div class="orig">${escapeHtml(m.originalQuestion)}</div>` : ''}
        ${
          isPractice
            ? '<div class="answer-box">作答区：</div>'
            : `<div class="detail"><strong>我的错答：</strong>${escapeHtml(m.myAnswer)}</div>
               <div class="detail std"><strong>正确答案 / 采分点：</strong><div class="pre">${escapeHtml(m.standardAnswer)}</div></div>
               <div class="detail reason"><strong>失分原因：</strong>${escapeHtml(m.reason)}</div>`
        }
      </article>`,
        )
        .join('\n')

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(profileTitle)} · 错题集（${subtitle}）</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif; color: #111827; max-width: 820px; margin: 0 auto; padding: 28px 24px 60px; line-height: 1.6; }
    header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #111827; padding-bottom: 12px; margin-bottom: 20px; }
    h1 { font-size: 20px; margin: 0; }
    .sub { color: #6b7280; font-size: 13px; margin-top: 4px; }
    .print-btn { padding: 8px 16px; background: #4f46e5; color: #fff; border: none; border-radius: 8px; cursor: pointer; font-size: 13px; }
    .item { border: 1px solid #d1d5db; border-radius: 10px; padding: 14px 16px; margin-bottom: 14px; page-break-inside: avoid; }
    .meta { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; font-size: 12px; color: #4b5563; margin-bottom: 6px; }
    .badge { background: #f3f4f6; padding: 2px 8px; border-radius: 999px; font-weight: 600; }
    h3 { font-size: 15px; margin: 4px 0 8px; }
    .orig { background: #f8fafc; border-left: 3px solid #4f46e5; padding: 8px 12px; white-space: pre-wrap; font-size: 13.5px; margin-bottom: 10px; }
    .detail { font-size: 13.5px; margin-bottom: 6px; }
    .std { background: #ecfdf5; padding: 8px 10px; border-radius: 6px; }
    .pre { white-space: pre-wrap; margin-top: 2px; }
    .reason { color: #b45309; }
    .answer-box { height: 76px; border: 1px dashed #9ca3af; border-radius: 6px; padding: 6px 10px; color: #9ca3af; font-size: 12px; margin-top: 8px; }
    .empty { color: #6b7280; text-align: center; padding: 40px 0; }
    @media print { .print-btn { display: none; } body { padding: 0; } }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>${escapeHtml(profileTitle)} · 错题集</h1>
      <div class="sub">${subtitle} · 共 ${items.length} 题 · 导出日期 ${escapeHtml(exportedAt)}</div>
    </div>
    <button class="print-btn" onclick="window.print()">打印 / 另存为 PDF</button>
  </header>
  ${cardsHtml}
</body>
</html>`
}

async function remapMistakesMeta(root, keyRemap, deletedKeys = []) {
  const metaPath = resolveSafePath(root, MISTAKES_META_REL_PATH)
  await updateFileAtomic(metaPath, (raw) => {
    if (raw === null) return `${JSON.stringify({ schemaVersion: 1, items: {} }, null, 2)}\n`
    const parsed = JSON.parse(raw)
    const oldItems = parsed && typeof parsed.items === 'object' && !Array.isArray(parsed.items) ? parsed.items : {}
    const delSet = new Set(deletedKeys)
    const hasChange = deletedKeys.some((k) => Object.hasOwn(oldItems, k))
      || [...keyRemap.keys()].some((k) => Object.hasOwn(oldItems, k))
    if (!hasChange) return raw

    const nextItems = {}
    // 1. 先保留所有未被删除、未被重映射的既有条目（防止被迁移条目静默覆盖，解决 P0-04）
    for (const [k, v] of Object.entries(oldItems)) {
      if (delSet.has(k) || keyRemap.has(k)) continue
      nextItems[k] = v
    }
    // 2. 再写入重映射后的条目；若目标键已有历史残留，则安全合并（保留更高 reviewCount 与 convertedCardId）
    for (const [oldKey, newKey] of keyRemap.entries()) {
      if (delSet.has(oldKey) || !Object.hasOwn(oldItems, oldKey)) continue
      const moving = oldItems[oldKey]
      if (Object.hasOwn(nextItems, newKey)) {
        const prev = nextItems[newKey]
        nextItems[newKey] = {
          ...prev,
          ...moving,
          reviewCount: Math.max(Number(prev?.reviewCount || 0), Number(moving?.reviewCount || 0)),
          convertedCardId: moving?.convertedCardId || prev?.convertedCardId || null,
        }
      } else {
        nextItems[newKey] = moving
      }
    }
    return `${JSON.stringify({ schemaVersion: 1, items: nextItems }, null, 2)}\n`
  })
}

/**
 * 行内编辑单条错题（v1.5.0）：按原始字节偏移精准替换目标行（逐字节保留 CRLF/CR 与所有非表格内容，P1-08），
 * 校验可选 expectedFingerprint 防止重号漂移误改（P0-03），在统一业务锁内原子迁移元数据（P0-04）。
 */
export async function updateMistake(root, profile, mistakeId, patch) {
  const cleanId = typeof mistakeId === 'string' ? mistakeId.trim() : ''
  if (!MISTAKE_ID_RE.test(cleanId)) {
    throw new WorkbenchError('INVALID_INPUT', 'mistakeId 格式无效', 400)
  }
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new WorkbenchError('INVALID_INPUT', '编辑参数必须为对象', 400)
  }
  const expectedFingerprint = typeof patch.expectedFingerprint === 'string' ? patch.expectedFingerprint.trim() : ''

  const opLockPath = resolveSafePath(root, MISTAKES_OP_LOCK_REL_PATH)
  const relFile = profile.paths?.mistakesFile || '03-真题与错题/错题本.md'
  const filePath = assertSafeMarkdownTarget(root, relFile, '错题本文件')

  return withFileLock(opLockPath, async () => {
    let updatedItem = null
    const keyRemap = new Map()

    await updateFileAtomic(filePath, (raw) => {
      if (raw === null) {
        throw new WorkbenchError('MISTAKE_NOT_FOUND', `未找到错题: ${cleanId}`, 404)
      }
      const beforeItems = parseMistakesMarkdownWithLines(raw)
      const targetIdx = beforeItems.findIndex((it) => it.mistakeId === cleanId)
      if (targetIdx === -1) {
        throw new WorkbenchError('MISTAKE_NOT_FOUND', `未找到错题: ${cleanId}`, 404)
      }
      const target = beforeItems[targetIdx]
      if (expectedFingerprint && target.fingerprint !== expectedFingerprint) {
        throw new WorkbenchError('MISTAKE_CONFLICT', '错题内容已发生变化（可能已被其他操作修改或删除），请刷新后重试', 409)
      }

      const nextCourse = patch.course !== undefined ? assertOptionalString(patch.course, 'course', 200) : target.course
      const nextQuestionType = patch.questionType !== undefined
        ? (assertOptionalString(patch.questionType, 'questionType', 100) || '自测')
        : target.questionType
      const nextTopic = patch.topic !== undefined
        ? assertOptionalString(patch.topic, 'topic', 1000).replace(/[\r\n]+/g, ' ')
        : target.topic
      const nextOrig = patch.originalQuestion !== undefined
        ? assertOptionalString(patch.originalQuestion, 'originalQuestion', 4000)
        : target.originalQuestion
      const nextMyAnswer = patch.myAnswer !== undefined
        ? (assertOptionalString(patch.myAnswer, 'myAnswer', 4000) || '未作答')
        : target.myAnswer
      const stdInput = patch.standardAnswer !== undefined ? patch.standardAnswer : patch.correctApproach
      const nextStd = stdInput !== undefined
        ? assertOptionalString(stdInput, 'standardAnswer', 4000)
        : target.standardAnswer
      const nextReason = patch.reason !== undefined
        ? (assertOptionalString(patch.reason, 'reason', 1000) || '待复盘')
        : target.reason

      if (!nextCourse) throw new WorkbenchError('INVALID_INPUT', '课程不能为空', 400)
      if (!nextTopic) throw new WorkbenchError('INVALID_INPUT', '题目/考点不能为空', 400)
      if (!nextStd) throw new WorkbenchError('INVALID_INPUT', '正确答案/采分点不能为空', 400)

      const newRow = `| ${target.date} | ${escapeTableCell(nextCourse)} | ${escapeTableCell(nextQuestionType)} | ${formatTopicCell(nextTopic, nextOrig)} | ${escapeTableCell(nextMyAnswer)} | ${escapeTableCell(nextStd)} | ${escapeTableCell(nextReason)} | ${target.rawReviewCell} |`
      const candidate = raw.slice(0, target.lineStart) + newRow + raw.slice(target.contentEnd)

      const afterItems = parseMistakesMarkdownWithLines(candidate)
      if (afterItems.length !== beforeItems.length) {
        throw new WorkbenchError('SERIALIZATION_MISMATCH', '错题编辑序列化校验失败，已取消写入', 400)
      }

      for (let i = 0; i < beforeItems.length; i += 1) {
        if (beforeItems[i].mistakeId !== afterItems[i].mistakeId) {
          keyRemap.set(beforeItems[i].mistakeId, afterItems[i].mistakeId)
        }
      }

      const afterTarget = afterItems[targetIdx]
      updatedItem = {
        mistakeId: afterTarget.mistakeId,
        fingerprint: afterTarget.fingerprint,
        date: afterTarget.date,
        course: afterTarget.course,
        courseCode: inferCourseCode(afterTarget.course, profile),
        questionType: afterTarget.questionType,
        topic: afterTarget.topic,
        originalQuestion: afterTarget.originalQuestion,
        myAnswer: afterTarget.myAnswer,
        standardAnswer: afterTarget.standardAnswer,
        reason: afterTarget.reason,
        reviewCount: afterTarget.reviewCount,
      }
      return candidate
    })

    if (keyRemap.size > 0) {
      await remapMistakesMeta(root, keyRemap)
    }

    const migratedFrom = updatedItem.mistakeId !== cleanId ? cleanId : null
    return { mistake: updatedItem, migratedFrom }
  })
}

/**
 * 删除单条错题（v1.5.0）：按原始字节偏移精准移除目标行（逐字节保留 CRLF 与非表格内容），
 * 校验可选 expectedFingerprint 防止重号漂移误删（P0-03），并在统一业务锁内清理/重映射元数据（P0-04）。
 */
export async function deleteMistake(root, profile, mistakeId, { expectedFingerprint = '' } = {}) {
  const cleanId = typeof mistakeId === 'string' ? mistakeId.trim() : ''
  if (!MISTAKE_ID_RE.test(cleanId)) {
    throw new WorkbenchError('INVALID_INPUT', 'mistakeId 格式无效', 400)
  }
  const cleanFp = typeof expectedFingerprint === 'string' ? expectedFingerprint.trim() : ''

  const opLockPath = resolveSafePath(root, MISTAKES_OP_LOCK_REL_PATH)
  const relFile = profile.paths?.mistakesFile || '03-真题与错题/错题本.md'
  const filePath = assertSafeMarkdownTarget(root, relFile, '错题本文件')

  return withFileLock(opLockPath, async () => {
    const keyRemap = new Map()
    let remainingCount = 0

    await updateFileAtomic(filePath, (raw) => {
      if (raw === null) {
        throw new WorkbenchError('MISTAKE_NOT_FOUND', `未找到错题: ${cleanId}`, 404)
      }
      const beforeItems = parseMistakesMarkdownWithLines(raw)
      const targetIdx = beforeItems.findIndex((it) => it.mistakeId === cleanId)
      if (targetIdx === -1) {
        throw new WorkbenchError('MISTAKE_NOT_FOUND', `未找到错题: ${cleanId}`, 404)
      }
      const target = beforeItems[targetIdx]
      if (cleanFp && target.fingerprint !== cleanFp) {
        throw new WorkbenchError('MISTAKE_CONFLICT', '错题内容已发生变化（可能已被其他操作修改或删除），请刷新后重试', 409)
      }

      const candidate = raw.slice(0, target.lineStart) + raw.slice(target.lineEnd)
      const afterItems = parseMistakesMarkdownWithLines(candidate)
      if (afterItems.length !== beforeItems.length - 1) {
        throw new WorkbenchError('SERIALIZATION_MISMATCH', '错题删除序列化校验失败，已取消写入', 400)
      }

      const keptBefore = beforeItems.filter((_, i) => i !== targetIdx)
      for (let i = 0; i < keptBefore.length; i += 1) {
        if (keptBefore[i].mistakeId !== afterItems[i].mistakeId) {
          keyRemap.set(keptBefore[i].mistakeId, afterItems[i].mistakeId)
        }
      }
      remainingCount = afterItems.length
      return candidate
    })

    await remapMistakesMeta(root, keyRemap, [cleanId])
    return { deletedMistakeId: cleanId, remainingCount }
  })
}
