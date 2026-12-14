import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readJsonIfExists, updateFileAtomic } from './atomic-fs.js'
import { assertStrictDate } from './schedule.js'
import { assertSafeMarkdownTarget, resolveSafePath, WorkbenchError } from './workspace.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const TEMPLATES_DIR = join(__dirname, '..', '..', 'templates')
export const PROFILE_REL_PATH = '.workbench/study-profile.json'
const ALLOWED_CATEGORIES = new Set(['exam', 'register', 'english', 'credit', 'other'])
const ALLOWED_KINDS = new Set(['english', 'main', 'review', 'other'])
const ALLOWED_ENGINES = new Set(['sm2', 'fsrs'])

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

function assertString(val, field, maxLen, allowEmpty = false) {
  if (typeof val !== 'string') {
    throw new WorkbenchError('INVALID_PROFILE', `${field} 必须为字符串`, 400)
  }
  const trimmed = val.trim()
  if (!allowEmpty && !trimmed) {
    throw new WorkbenchError('INVALID_PROFILE', `${field} 不能为空`, 400)
  }
  if (trimmed.length > maxLen) {
    throw new WorkbenchError('INVALID_PROFILE', `${field} 不能超过 ${maxLen} 字符`, 400)
  }
  return trimmed
}

export async function loadTemplate(templateId = 'zhejiang-chinese-202704') {
  if (typeof templateId !== 'string' || !/^[a-z0-9-]+$/i.test(templateId)) {
    throw new WorkbenchError('INVALID_TEMPLATE', '模板名称不合法', 400)
  }
  const tplPath = join(TEMPLATES_DIR, `${templateId}.profile.json`)
  if (!existsSync(tplPath)) {
    throw new WorkbenchError('TEMPLATE_NOT_FOUND', `未找到模板: ${templateId}`, 404)
  }
  const raw = await readFile(tplPath, 'utf8')
  return JSON.parse(raw)
}

export function validateDeadlines(deadlines) {
  if (!Array.isArray(deadlines)) {
    throw new WorkbenchError('INVALID_DEADLINES', 'deadlines 必须为数组', 400)
  }
  if (deadlines.length > 100) {
    throw new WorkbenchError('INVALID_DEADLINES', '时间窗数量不能超过 100 条', 400)
  }
  const seenIds = new Set()
  return deadlines.map((item, idx) => {
    if (!isPlainObject(item)) {
      throw new WorkbenchError('INVALID_DEADLINES', `第 ${idx + 1} 条时间窗格式无效`, 400)
    }
    const id = item.id !== undefined ? assertString(item.id, `deadlines[${idx}].id`, 100) : `dl-${idx + 1}-${Date.now()}`
    if (seenIds.has(id)) {
      throw new WorkbenchError('INVALID_DEADLINES', `时间窗 ID 重复: ${id}`, 400)
    }
    seenIds.add(id)

    const title = assertString(item.title, `deadlines[${idx}].title`, 200)
    const date = assertStrictDate(item.date, `deadlines[${idx}].date`)
    const category = item.category === undefined ? 'other' : assertString(item.category, `deadlines[${idx}].category`, 30)
    if (!ALLOWED_CATEGORIES.has(category)) {
      throw new WorkbenchError('INVALID_DEADLINES', `第 ${idx + 1} 条时间窗分类无效: ${category}`, 400)
    }
    const source = item.source === undefined ? '' : assertString(item.source, `deadlines[${idx}].source`, 200, true)
    const action = item.action === undefined ? '' : assertString(item.action, `deadlines[${idx}].action`, 500, true)
    return { id, title, category, date, source, action }
  })
}

function validateBlock(block, fieldPrefix, seenIds) {
  if (!isPlainObject(block)) {
    throw new WorkbenchError('INVALID_PROFILE', `${fieldPrefix} 必须为对象`, 400)
  }
  const id = assertString(block.id, `${fieldPrefix}.id`, 100)
  if (seenIds.has(id)) {
    throw new WorkbenchError('INVALID_PROFILE', `任务块 ID 重复: ${id}`, 400)
  }
  seenIds.add(id)
  const title = assertString(block.title, `${fieldPrefix}.title`, 200)
  const time = block.time === undefined ? '' : assertString(block.time, `${fieldPrefix}.time`, 60, true)
  const courseCode = block.courseCode === undefined ? 'GENERAL' : assertString(block.courseCode, `${fieldPrefix}.courseCode`, 40)
  const kind = block.kind === undefined ? 'other' : assertString(block.kind, `${fieldPrefix}.kind`, 20)
  if (!ALLOWED_KINDS.has(kind)) {
    throw new WorkbenchError('INVALID_PROFILE', `${fieldPrefix}.kind 无效: ${kind}`, 400)
  }
  if (!Number.isInteger(block.minutes) || block.minutes < 1 || block.minutes > 600) {
    throw new WorkbenchError('INVALID_PROFILE', `${fieldPrefix}.minutes 必须为 1..600 的整数`, 400)
  }
  return { id, time, title, courseCode, kind, minutes: block.minutes }
}

export function validateWeeklySchedule(weeklySchedule) {
  if (!isPlainObject(weeklySchedule)) {
    throw new WorkbenchError('INVALID_PROFILE', 'weeklySchedule 必须为对象', 400)
  }
  const out = {}
  const seenBlockIds = new Set()
  for (const [dayKey, blocks] of Object.entries(weeklySchedule)) {
    if (!/^[1-7]$/.test(dayKey)) {
      throw new WorkbenchError('INVALID_PROFILE', `weeklySchedule 键必须为 1..7: ${dayKey}`, 400)
    }
    if (!Array.isArray(blocks) || blocks.length > 20) {
      throw new WorkbenchError('INVALID_PROFILE', `weeklySchedule.${dayKey} 必须为长度 <= 20 的数组`, 400)
    }
    out[dayKey] = blocks.map((b, idx) => validateBlock(b, `weeklySchedule.${dayKey}[${idx}]`, seenBlockIds))
  }
  return out
}

export function validateProfile(profile, root = null) {
  if (!isPlainObject(profile)) {
    throw new WorkbenchError('INVALID_PROFILE', 'profile 必须为对象', 400)
  }
  const title = assertString(profile.title, 'profile.title', 200)
  const profileId = profile.profileId === undefined ? 'custom-profile' : assertString(profile.profileId, 'profile.profileId', 100)

  if (!isPlainObject(profile.examTarget)) {
    throw new WorkbenchError('INVALID_PROFILE', 'examTarget 必须为对象', 400)
  }
  const examDate = assertStrictDate(profile.examTarget.examDate, 'examTarget.examDate')
  const planStartDate = assertStrictDate(profile.examTarget.planStartDate, 'examTarget.planStartDate')
  const label = profile.examTarget.label === undefined ? '目标考期' : assertString(profile.examTarget.label, 'examTarget.label', 100)
  const weekStartDay = profile.examTarget.weekStartDay === undefined ? 1 : profile.examTarget.weekStartDay
  if (weekStartDay !== 1) {
    throw new WorkbenchError('INVALID_PROFILE', 'V1 仅支持 weekStartDay = 1（周一）', 400)
  }

  if (!Array.isArray(profile.courses) || profile.courses.length === 0 || profile.courses.length > 50) {
    throw new WorkbenchError('INVALID_PROFILE', 'courses 必须包含 1..50 门课程', 400)
  }

  const seenCourseCodes = new Set()
  const seenTargets = new Set()
  const courses = profile.courses.map((c, idx) => {
    if (!isPlainObject(c)) {
      throw new WorkbenchError('INVALID_PROFILE', `courses[${idx}] 必须为对象`, 400)
    }
    const code = assertString(c.code, `courses[${idx}].code`, 30)
    if (seenCourseCodes.has(code)) {
      throw new WorkbenchError('INVALID_PROFILE', `课程代码重复: ${code}`, 400)
    }
    seenCourseCodes.add(code)
    const name = assertString(c.name, `courses[${idx}].name`, 100)
    const credits = c.credits === undefined ? 0 : c.credits
    if (typeof credits !== 'number' || !Number.isFinite(credits) || credits < 0 || credits > 100) {
      throw new WorkbenchError('INVALID_PROFILE', `courses[${idx}].credits 无效`, 400)
    }
    const examTerm = c.examTerm === undefined ? '' : assertString(c.examTerm, `courses[${idx}].examTerm`, 40, true)
    const status = c.status === undefined ? 'active' : assertString(c.status, `courses[${idx}].status`, 30)
    const notesDir = c.notesDir === undefined ? '' : assertString(c.notesDir, `courses[${idx}].notesDir`, 300, true)
    const cardsFile = c.cardsFile === undefined ? '' : assertString(c.cardsFile, `courses[${idx}].cardsFile`, 300, true)
    const color = c.color === undefined ? '#6366f1' : assertString(c.color, `courses[${idx}].color`, 30)

    if (cardsFile && root) {
      const targetAbs = resolve(assertSafeMarkdownTarget(root, cardsFile, `课程 ${code} 背诵卡文件`))
      if (seenTargets.has(targetAbs)) {
        throw new WorkbenchError('TARGET_CONFLICT', `多门课程指向同一个背诵卡文件: ${cardsFile}`, 400)
      }
      seenTargets.add(targetAbs)
    }

    return { code, name, credits, examTerm, status, notesDir, cardsFile, color }
  })

  const mistakesFile = profile.paths?.mistakesFile === undefined
    ? '03-真题与错题/错题本.md'
    : assertString(profile.paths.mistakesFile, 'paths.mistakesFile', 300)
  const weeklyLogFile = profile.paths?.weeklyLogFile === undefined
    ? '05-进度追踪/周记录.md'
    : assertString(profile.paths.weeklyLogFile, 'paths.weeklyLogFile', 300)

  if (root) {
    const mistakesAbs = resolve(assertSafeMarkdownTarget(root, mistakesFile, '错题本文件'))
    if (seenTargets.has(mistakesAbs)) {
      throw new WorkbenchError('TARGET_CONFLICT', `错题本文件与背诵卡文件冲突: ${mistakesFile}`, 400)
    }
    seenTargets.add(mistakesAbs)
  }

  const rulesRaw = profile.rules === undefined ? [] : profile.rules
  if (!Array.isArray(rulesRaw) || rulesRaw.length > 30) {
    throw new WorkbenchError('INVALID_PROFILE', 'rules 必须为长度 <= 30 的数组', 400)
  }
  const rules = rulesRaw.map((r, idx) => assertString(r, `rules[${idx}]`, 200))

  const otRaw = profile.overtimeFallback === undefined ? { minutes: 30, blocks: [] } : profile.overtimeFallback
  if (!isPlainObject(otRaw) || !Array.isArray(otRaw.blocks) || otRaw.blocks.length > 10) {
    throw new WorkbenchError('INVALID_PROFILE', 'overtimeFallback 格式无效', 400)
  }
  const otSeenIds = new Set()
  const otBlocks = otRaw.blocks.map((b, idx) => validateBlock(b, `overtimeFallback.blocks[${idx}]`, otSeenIds))
  const otMinutes = otRaw.minutes === undefined ? 30 : otRaw.minutes
  if (!Number.isInteger(otMinutes) || otMinutes < 1 || otMinutes > 600) {
    throw new WorkbenchError('INVALID_PROFILE', 'overtimeFallback.minutes 必须为 1..600 的整数', 400)
  }

  const weeklySchedule = validateWeeklySchedule(profile.weeklySchedule === undefined ? {} : profile.weeklySchedule)
  const deadlines = validateDeadlines(profile.deadlines === undefined ? [] : profile.deadlines)
  const reviewEngine = profile.reviewEngine === undefined ? 'sm2' : assertString(profile.reviewEngine, 'reviewEngine', 20)
  if (!ALLOWED_ENGINES.has(reviewEngine)) {
    throw new WorkbenchError('INVALID_PROFILE', `reviewEngine 仅支持 sm2 或 fsrs: ${reviewEngine}`, 400)
  }

  return {
    schemaVersion: 1,
    profileId,
    title,
    reviewEngine,
    examTarget: { label, examDate, planStartDate, weekStartDay: 1 },
    rules,
    overtimeFallback: { minutes: otMinutes, blocks: otBlocks },
    courses,
    weeklySchedule,
    deadlines,
    paths: { mistakesFile, weeklyLogFile },
  }
}

export async function readProfile(root) {
  const filePath = resolveSafePath(root, PROFILE_REL_PATH)
  let raw = null
  try {
    raw = await readJsonIfExists(filePath)
  } catch (err) {
    throw new WorkbenchError('PROFILE_CORRUPTED', `study-profile.json 解析失败: ${err.message}`, 500)
  }
  if (raw === null) return null
  return validateProfile(raw, root)
}

export async function initProfile(root, options = {}) {
  if (options.force !== undefined && typeof options.force !== 'boolean') {
    throw new WorkbenchError('INVALID_INPUT', 'force 必须为布尔值', 400)
  }
  const filePath = resolveSafePath(root, PROFILE_REL_PATH)
  const raw = options.profile !== undefined
    ? options.profile
    : await loadTemplate(options.templateId || 'zhejiang-chinese-202704')
  const validated = validateProfile(raw, root)

  await updateFileAtomic(filePath, (currentRaw) => {
    if (currentRaw !== null && options.force !== true) {
      throw new WorkbenchError('PROFILE_EXISTS', 'study-profile.json 已存在，如需重置请传 force: true', 409)
    }
    return `${JSON.stringify(validated, null, 2)}\n`
  })
  return validated
}

export async function updateDeadlines(root, deadlines) {
  const validatedDeadlines = validateDeadlines(deadlines)
  const filePath = resolveSafePath(root, PROFILE_REL_PATH)
  let updated = null

  await updateFileAtomic(filePath, (currentRaw) => {
    if (currentRaw === null) {
      throw new WorkbenchError('PROFILE_NOT_INITIALIZED', '尚未初始化 study-profile.json', 404)
    }
    const parsed = JSON.parse(currentRaw)
    const current = validateProfile(parsed, root)
    updated = { ...current, deadlines: validatedDeadlines }
    return `${JSON.stringify(updated, null, 2)}\n`
  })

  return updated
}

export async function updateWeeklySchedule(root, weeklySchedule) {
  const validatedSchedule = validateWeeklySchedule(weeklySchedule)
  const filePath = resolveSafePath(root, PROFILE_REL_PATH)
  let updated = null

  await updateFileAtomic(filePath, (currentRaw) => {
    if (currentRaw === null) {
      throw new WorkbenchError('PROFILE_NOT_INITIALIZED', '尚未初始化 study-profile.json', 404)
    }
    const parsed = JSON.parse(currentRaw)
    const current = validateProfile(parsed, root)
    updated = { ...current, weeklySchedule: validatedSchedule }
    return `${JSON.stringify(updated, null, 2)}\n`
  })

  return updated
}

export async function updateReviewEngine(root, reviewEngine) {
  if (typeof reviewEngine !== 'string' || !ALLOWED_ENGINES.has(reviewEngine)) {
    throw new WorkbenchError('INVALID_INPUT', 'reviewEngine 仅支持 sm2 或 fsrs', 400)
  }
  const filePath = resolveSafePath(root, PROFILE_REL_PATH)
  let updated = null
  await updateFileAtomic(filePath, (currentRaw) => {
    if (currentRaw === null) {
      throw new WorkbenchError('PROFILE_NOT_INITIALIZED', '尚未初始化 study-profile.json', 404)
    }
    const current = validateProfile(JSON.parse(currentRaw), root)
    updated = { ...current, reviewEngine }
    return `${JSON.stringify(updated, null, 2)}\n`
  })
  return updated
}
