import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readJsonIfExists, updateFileAtomic } from './atomic-fs.js'
import { addDays, assertStrictDate, formatLocalDate } from './schedule.js'
import { assertSafeMarkdownTarget, assertSafeStudyDir, resolveSafePath, WorkbenchError } from './workspace.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const TEMPLATES_DIR = join(__dirname, '..', '..', 'templates')
export const PROFILE_REL_PATH = '.workbench/study-profile.json'
const ALLOWED_CATEGORIES = new Set(['exam', 'register', 'english', 'credit', 'other'])
const ALLOWED_KINDS = new Set(['english', 'main', 'review', 'other'])
const ALLOWED_ENGINES = new Set(['sm2', 'fsrs'])

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

const CONTROL_CHAR_RE = /[\r\n\u0000-\u001f\u007f]/

function assertString(val, field, maxLen, allowEmpty = false, singleLine = false) {
  if (typeof val !== 'string') {
    throw new WorkbenchError('INVALID_PROFILE', `${field} 必须为字符串`, 400)
  }
  const trimmed = val.trim()
  if (!allowEmpty && !trimmed) {
    throw new WorkbenchError('INVALID_PROFILE', `${field} 不能为空`, 400)
  }
  if (singleLine && CONTROL_CHAR_RE.test(trimmed)) {
    throw new WorkbenchError('INVALID_PROFILE', `${field} 不能包含换行或控制字符`, 400)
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
  const title = assertString(profile.title, 'profile.title', 200, false, true)
  const profileId = profile.profileId === undefined ? 'custom-profile' : assertString(profile.profileId, 'profile.profileId', 100, false, true)

  if (!isPlainObject(profile.examTarget)) {
    throw new WorkbenchError('INVALID_PROFILE', 'examTarget 必须为对象', 400)
  }
  const examDate = assertStrictDate(profile.examTarget.examDate, 'examTarget.examDate')
  const planStartDate = assertStrictDate(profile.examTarget.planStartDate, 'examTarget.planStartDate')
  const label = profile.examTarget.label === undefined ? '目标考期' : assertString(profile.examTarget.label, 'examTarget.label', 100, false, true)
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
    const code = assertString(c.code, `courses[${idx}].code`, 30, false, true)
    if (seenCourseCodes.has(code)) {
      throw new WorkbenchError('INVALID_PROFILE', `课程代码重复: ${code}`, 400)
    }
    seenCourseCodes.add(code)
    const name = assertString(c.name, `courses[${idx}].name`, 100, false, true)
    const credits = c.credits === undefined ? 0 : c.credits
    if (typeof credits !== 'number' || !Number.isFinite(credits) || credits < 0 || credits > 300) {
      throw new WorkbenchError('INVALID_PROFILE', `courses[${idx}].credits 无效`, 400)
    }
    const examTerm = c.examTerm === undefined ? '' : assertString(c.examTerm, `courses[${idx}].examTerm`, 40, true, true)
    const status = c.status === undefined ? 'active' : assertString(c.status, `courses[${idx}].status`, 30, false, true)
    const notesDir = c.notesDir === undefined ? '' : assertString(c.notesDir, `courses[${idx}].notesDir`, 300, true, true)
    const cardsFile = c.cardsFile === undefined ? '' : assertString(c.cardsFile, `courses[${idx}].cardsFile`, 300, true, true)
    const color = c.color === undefined ? '#6366f1' : assertString(c.color, `courses[${idx}].color`, 30, false, true)

    if (notesDir && root) {
      assertSafeStudyDir(root, notesDir, `课程 ${code} 笔记目录`)
    }
    if (cardsFile && root) {
      const targetAbs = resolve(assertSafeMarkdownTarget(root, cardsFile, `课程 ${code} 背诵卡文件`))
      const targetKey = targetAbs.toLowerCase()
      if (seenTargets.has(targetKey)) {
        throw new WorkbenchError('TARGET_CONFLICT', `多门课程指向同一个背诵卡文件: ${cardsFile}`, 400)
      }
      seenTargets.add(targetKey)
    }

    return { code, name, credits, examTerm, status, notesDir, cardsFile, color }
  })

  const mistakesFile = profile.paths?.mistakesFile === undefined
    ? '03-真题与错题/错题本.md'
    : assertString(profile.paths.mistakesFile, 'paths.mistakesFile', 300, false, true)
  const weeklyLogFile = profile.paths?.weeklyLogFile === undefined
    ? '05-进度追踪/周记录.md'
    : assertString(profile.paths.weeklyLogFile, 'paths.weeklyLogFile', 300, false, true)

  if (root) {
    const mistakesAbs = resolve(assertSafeMarkdownTarget(root, mistakesFile, '错题本文件'))
    const mistakesKey = mistakesAbs.toLowerCase()
    if (seenTargets.has(mistakesKey)) {
      throw new WorkbenchError('TARGET_CONFLICT', `错题本文件与背诵卡文件冲突: ${mistakesFile}`, 400)
    }
    seenTargets.add(mistakesKey)

    const weeklyAbs = resolve(assertSafeMarkdownTarget(root, weeklyLogFile, '周记录文件'))
    const weeklyKey = weeklyAbs.toLowerCase()
    if (seenTargets.has(weeklyKey)) {
      throw new WorkbenchError('TARGET_CONFLICT', `周记录文件与背诵卡/错题本文件冲突: ${weeklyLogFile}`, 400)
    }
    seenTargets.add(weeklyKey)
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

  const updatedAt = typeof profile.updatedAt === 'string' && profile.updatedAt.trim() ? profile.updatedAt.trim() : undefined

  return {
    schemaVersion: 1,
    ...(updatedAt ? { updatedAt } : {}),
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

function parseTimeRangeMinutes(timeStr) {
  const m = String(timeStr || '').trim().match(/^(\d{1,2}):(\d{2})\s*[-–—~]\s*(\d{1,2}):(\d{2})$/)
  if (!m) return null
  const start = Number(m[1]) * 60 + Number(m[2])
  const end = Number(m[3]) * 60 + Number(m[4])
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > 24 * 60 || end <= start) return null
  return { start, end }
}

function formatMinutesRange(start, end) {
  const fmt = (mins) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`
  return `${fmt(start)}-${fmt(end)}`
}

function rangesOverlap(a, b) {
  return a.start < b.end && b.start < a.end
}

export async function initProfile(root, options = {}) {
  if (options.force !== undefined && typeof options.force !== 'boolean') {
    throw new WorkbenchError('INVALID_INPUT', 'force 必须为布尔值', 400)
  }
  const filePath = resolveSafePath(root, PROFILE_REL_PATH)
  const baseRaw = options.profile !== undefined
    ? options.profile
    : await loadTemplate(options.templateId || 'zhejiang-chinese-202704')
  let raw = baseRaw
  if (options.profile === undefined && isPlainObject(options.customize)) {
    const c = options.customize
    const nextCourses = Array.isArray(c.courses) && c.courses.length > 0
      ? c.courses
          .map((item, idx) => {
            const name = typeof item?.name === 'string' ? item.name.trim() : ''
            if (!name) return null
            const baseCourse = Array.isArray(baseRaw.courses) ? baseRaw.courses[idx] : null
            const code = typeof item?.code === 'string' && item.code.trim()
              ? item.code.trim()
              : (baseCourse?.code || `SUBJ-${String(idx + 1).padStart(2, '0')}`)
            const seg = `${sanitizeDirSegment(code)}-${sanitizeDirSegment(name)}`
            const notesDir = `02-课程笔记/${seg}`
            return {
              code,
              name,
              credits: baseCourse?.credits ?? 4,
              examTerm: baseCourse?.examTerm || '下一考期',
              status: 'active',
              notesDir,
              cardsFile: `${notesDir}/背诵卡.md`,
              color: baseCourse?.color || ['#007AFF', '#30D158', '#FF9F0A', '#AF52DE', '#FF453A'][idx % 5],
            }
          })
          .filter(Boolean)
      : baseRaw.courses
    const finalCourses = nextCourses.length > 0 ? nextCourses : baseRaw.courses
    const nextExamDate = typeof c.examDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.examDate.trim())
      ? c.examDate.trim()
      : baseRaw.examTarget.examDate

    // P1-01: 仅同步 exam 类别的时间窗，绝不覆盖 register 等其他日期
    let examUpdated = false
    const nextDeadlines = Array.isArray(baseRaw.deadlines)
      ? baseRaw.deadlines.map((d) => {
          if (!examUpdated && d?.category === 'exam') {
            examUpdated = true
            return { ...d, date: nextExamDate }
          }
          return d
        })
      : []

    // P1-02 / M32-P1-08 / M32-P1-09: 仅删除确属已移除科目的任务，保留所有通用/跨科任务（如 ENGLISH/REVIEW/ALL）；改名不留简称残留；新增科目避开已有时间段
    let nextWeeklySchedule = baseRaw.weeklySchedule
    if (Array.isArray(c.courses) && c.courses.length > 0 && isPlainObject(baseRaw.weeklySchedule)) {
      const validCourseMap = new Map(finalCourses.map((fc) => [fc.code, fc]))
      const oldCourseNameByCode = new Map((baseRaw.courses || []).map((bc) => [bc.code, bc.name]))
      const removedCourseCodes = new Set(
        (baseRaw.courses || []).map((bc) => bc.code).filter((code) => !validCourseMap.has(code)),
      )
      const mappedSchedule = {}
      const coveredCodes = new Set()
      for (const dayKey of Object.keys(baseRaw.weeklySchedule)) {
        const blocks = Array.isArray(baseRaw.weeklySchedule[dayKey]) ? baseRaw.weeklySchedule[dayKey] : []
        const kept = []
        for (const blk of blocks) {
          if (!blk) continue
          const code = blk.courseCode || 'ALL'
          if (removedCourseCodes.has(code)) continue
          if (validCourseMap.has(code)) {
            const newName = validCourseMap.get(code).name
            const oldName = oldCourseNameByCode.get(code)
            let title = String(blk.title || '')
            if (oldName && oldName !== newName) {
              if (title.includes(oldName)) {
                title = title.replaceAll(oldName, () => newName)
              } else {
                title = `${newName}核心精讲 + 复习巩固`
              }
            }
            kept.push({ ...blk, title })
            coveredCodes.add(code)
          } else {
            // 非课程通用任务（如 ALL / GENERAL / ENGLISH / REVIEW）原样保留
            kept.push(blk)
          }
        }
        mappedSchedule[dayKey] = kept
      }
      // 为新增且尚未排进课表的科目按分钟区间判交集，分配不重叠的日期与时段（允许首尾相接，耗尽则报错提示）
      const preferredStarts = [
        20 * 60, 21 * 60, 19 * 60, 18 * 60, 22 * 60,
        8 * 60, 9 * 60, 10 * 60, 14 * 60, 15 * 60, 16 * 60, 17 * 60,
        11 * 60, 12 * 60, 13 * 60, 7 * 60,
      ]
      const dayOrder = ['1', '2', '3', '4', '5', '6', '7']
      let addIdx = 0
      for (const fc of finalCourses) {
        if (coveredCodes.has(fc.code)) continue
        addIdx += 1
        const sortedDays = [...dayOrder].sort((a, b) => (mappedSchedule[a]?.length || 0) - (mappedSchedule[b]?.length || 0))
        let chosenDay = null
        let chosenTime = ''
        for (const dk of sortedDays) {
          const dayBlocks = mappedSchedule[dk] || []
          if (dayBlocks.length >= 20) continue
          const occupied = dayBlocks.map((b) => parseTimeRangeMinutes(b.time)).filter(Boolean)
          // 候选起点：优先常规整点 + 既有任务结束时刻（支持首尾无缝衔接）
          const dynamicStarts = [...preferredStarts]
          for (const occ of occupied) {
            if (occ.end + 60 <= 23 * 60 && !dynamicStarts.includes(occ.end)) {
              dynamicStarts.push(occ.end)
            }
          }
          for (const start of dynamicStarts) {
            const cand = { start, end: start + 60 }
            if (!occupied.some((occ) => rangesOverlap(cand, occ))) {
              chosenDay = dk
              chosenTime = formatMinutesRange(cand.start, cand.end)
              break
            }
          }
          if (chosenDay) break
        }
        if (!chosenDay || !chosenTime) {
          throw new WorkbenchError(
            'SCHEDULE_CONFLICT',
            `本周课表可用时段已排满，无法为新增科目「${fc.name}」自动分配不冲突的时间段，请减少科目数或初始化后在课表编辑器中手动调整`,
            400,
          )
        }
        if (!Array.isArray(mappedSchedule[chosenDay])) mappedSchedule[chosenDay] = []
        mappedSchedule[chosenDay].push({
          id: `custom-${sanitizeDirSegment(fc.code).toLowerCase()}-${addIdx}`,
          time: chosenTime,
          title: `${fc.name}核心精讲 + 制作记忆卡`,
          courseCode: fc.code,
          kind: 'main',
          minutes: 60,
        })
      }
      nextWeeklySchedule = mappedSchedule
    }

    raw = {
      ...baseRaw,
      title: typeof c.title === 'string' && c.title.trim() ? c.title.trim() : baseRaw.title,
      examTarget: {
        ...baseRaw.examTarget,
        label: typeof c.examLabel === 'string' && c.examLabel.trim() ? c.examLabel.trim() : baseRaw.examTarget.label,
        examDate: nextExamDate,
      },
      courses: finalCourses,
      weeklySchedule: nextWeeklySchedule,
      deadlines: nextDeadlines,
    }
  }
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

export async function listTemplates() {
  let entries = []
  try {
    entries = await readdir(TEMPLATES_DIR)
  } catch {
    return []
  }
  const items = []
  for (const name of entries.sort()) {
    if (!name.endsWith('.profile.json')) continue
    const templateId = name.slice(0, -'.profile.json'.length)
    try {
      const raw = await readFile(join(TEMPLATES_DIR, name), 'utf8')
      const parsed = validateProfile(JSON.parse(raw), null)
      items.push({
        templateId,
        title: parsed.title,
        examLabel: parsed.examTarget.label,
        examDate: parsed.examTarget.examDate,
        reviewEngine: parsed.reviewEngine,
        courseCount: parsed.courses.length,
        courses: parsed.courses.map((c) => ({ code: c.code, name: c.name })),
        coursesPreview: parsed.courses.map((c) => `${c.code} ${c.name}`).slice(0, 6),
      })
    } catch {
      // skip invalid template files
    }
  }
  return items
}

function sanitizeDirSegment(val) {
  return String(val || '')
    .trim()
    .replace(/[\\/:*?"<>|.\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'course'
}

export async function updateProfileMeta(root, patch) {
  if (!isPlainObject(patch)) {
    throw new WorkbenchError('INVALID_INPUT', 'meta 参数必须为对象', 400)
  }
  if (patch.examTarget !== undefined && !isPlainObject(patch.examTarget)) {
    throw new WorkbenchError('INVALID_INPUT', 'examTarget 必须为对象', 400)
  }
  const expectedUpdatedAt = typeof patch.expectedUpdatedAt === 'string' && patch.expectedUpdatedAt.trim()
    ? patch.expectedUpdatedAt.trim()
    : null
  const filePath = resolveSafePath(root, PROFILE_REL_PATH)
  let updated = null
  await updateFileAtomic(filePath, (currentRaw) => {
    if (currentRaw === null) {
      throw new WorkbenchError('PROFILE_NOT_INITIALIZED', '尚未初始化 study-profile.json', 404)
    }
    const current = validateProfile(JSON.parse(currentRaw), root)
    if (expectedUpdatedAt && current.updatedAt && current.updatedAt !== expectedUpdatedAt) {
      throw new WorkbenchError('PROFILE_CONFLICT', '方案已被其他页面修改，请刷新后再保存', 409)
    }
    const candidate = {
      ...current,
      updatedAt: new Date().toISOString(),
      title: patch.title !== undefined ? patch.title : current.title,
      examTarget: patch.examTarget !== undefined
        ? { ...current.examTarget, ...patch.examTarget }
        : current.examTarget,
      rules: patch.rules !== undefined ? patch.rules : current.rules,
      overtimeFallback: patch.overtimeFallback !== undefined ? patch.overtimeFallback : current.overtimeFallback,
    }
    updated = validateProfile(candidate, root)
    return `${JSON.stringify(updated, null, 2)}\n`
  })
  return updated
}

export async function updateProfileCourses(root, rawCourses, expectedUpdatedAt = null) {
  if (!Array.isArray(rawCourses) || rawCourses.length === 0 || rawCourses.length > 50) {
    throw new WorkbenchError('INVALID_INPUT', 'courses 必须包含 1..50 门课程', 400)
  }
  const filePath = resolveSafePath(root, PROFILE_REL_PATH)
  let updated = null
  await updateFileAtomic(filePath, (currentRaw) => {
    if (currentRaw === null) {
      throw new WorkbenchError('PROFILE_NOT_INITIALIZED', '尚未初始化 study-profile.json', 404)
    }
    const current = validateProfile(JSON.parse(currentRaw), root)
    if (expectedUpdatedAt && current.updatedAt && current.updatedAt !== expectedUpdatedAt) {
      throw new WorkbenchError('PROFILE_CONFLICT', '科目配置已被其他页面修改，请刷新后再保存', 409)
    }
    const existingByCode = new Map(current.courses.map((c) => [c.code, c]))
    const normalized = rawCourses.map((c) => {
      if (!isPlainObject(c)) {
        throw new WorkbenchError('INVALID_PROFILE', '每门课程必须为对象', 400)
      }
      const code = assertString(c.code, 'courses[].code', 30, false, true)
      const name = assertString(c.name, 'courses[].name', 100, false, true)
      const prev = existingByCode.get(code)
      const safeFolder = `${sanitizeDirSegment(code)}-${sanitizeDirSegment(name)}`
      if (c.notesDir !== undefined && typeof c.notesDir !== 'string') {
        throw new WorkbenchError('INVALID_PROFILE', 'notesDir 必须为字符串', 400)
      }
      if (c.cardsFile !== undefined && typeof c.cardsFile !== 'string') {
        throw new WorkbenchError('INVALID_PROFILE', 'cardsFile 必须为字符串', 400)
      }
      const notesDir = c.notesDir && c.notesDir.trim()
        ? c.notesDir.trim()
        : (prev?.notesDir || `02-课程笔记/${safeFolder}`)
      const cardsFile = c.cardsFile && c.cardsFile.trim()
        ? c.cardsFile.trim()
        : (prev?.cardsFile || `02-课程笔记/${safeFolder}/背诵卡.md`)
      return {
        code,
        name,
        credits: c.credits === undefined ? (prev?.credits ?? 0) : c.credits,
        examTerm: c.examTerm === undefined ? (prev?.examTerm ?? '') : c.examTerm,
        status: c.status === undefined ? (prev?.status ?? 'active') : c.status,
        notesDir,
        cardsFile,
        color: c.color === undefined ? (prev?.color ?? '#6366f1') : c.color,
      }
    })
    updated = validateProfile({ ...current, updatedAt: new Date().toISOString(), courses: normalized }, root)
    return `${JSON.stringify(updated, null, 2)}\n`
  })
  return updated
}

export function buildAiProfilePrompt({ goalText, examDate = '', dailyMinutes = 90, todayStr = formatLocalDate() }) {
  const cleanGoal = typeof goalText === 'string' ? goalText.trim() : ''
  if (!cleanGoal || cleanGoal.length > 2000) {
    throw new WorkbenchError('INVALID_INPUT', '请用 1..2000 字描述你的备考目标与科目', 400)
  }
  const safeExamDate = examDate ? assertStrictDate(examDate, 'examDate') : ''
  if (typeof dailyMinutes !== 'number' || !Number.isInteger(dailyMinutes) || dailyMinutes < 15 || dailyMinutes > 600) {
    throw new WorkbenchError('INVALID_INPUT', 'dailyMinutes 必须为 15..600 的整数', 400)
  }
  const mins = dailyMinutes

  const systemPrompt = '你是专业的备考规划架构师。请根据用户的考试目标，输出一个严格合法的 study-profile.json 配置对象，不要输出任何前言、后语或多余解释。'
  const userPrompt = [
    `今天是 ${todayStr}。用户备考目标：`,
    cleanGoal,
    safeExamDate ? `目标考试日期：${safeExamDate}` : '（如用户未指定考试日期，请按合理考期估算一个未来 YYYY-MM-DD 日期）',
    `工作日日均可用学习时长：约 ${mins} 分钟`,
    '',
    '请严格输出以下 JSON Schema：',
    '{',
    '  "title": "方案名称（如：2027 法考客观题+主观题备考）",',
    '  "examTarget": { "label": "考期名称", "examDate": "YYYY-MM-DD", "planStartDate": "' + todayStr + '", "weekStartDay": 1 },',
    '  "rules": ["铁律1", "铁律2", "铁律3"],',
    '  "overtimeFallback": { "minutes": 30, "blocks": [{ "id": "ot-1", "title": "加班保底任务", "minutes": 30, "kind": "review", "courseCode": "ALL" }] },',
    '  "courses": [{ "code": "简短英文或数字代码", "name": "科目名", "credits": 100, "examTerm": "2027", "color": "#6366f1" }],',
    '  "weeklySchedule": {',
    '    "1": [{ "id": "w1-1", "time": "19:30-20:30", "title": "学习任务", "courseCode": "对应科目code", "kind": "main", "minutes": 60 }]',
    '  },',
    '  "deadlines": [{ "id": "dl-1", "title": "正式考试", "category": "exam", "date": "YYYY-MM-DD" }]',
    '}',
    '要求：weeklySchedule 覆盖 "1" 到 "7"，所有任务块 id 全局唯一，kind 仅限 english/main/review/other，category 仅限 exam/register/english/credit/other。',
  ].join('\n')

  return { systemPrompt, userPrompt }
}

/**
 * 严格解析、安全规范化并校验 AI 生成的备考方案草案（绝不放行越界路径）。
 */
export function parseAiProfileDraft(rawText, root = null, todayStr = formatLocalDate()) {
  const raw = String(rawText || '').trim()
  const match = raw.match(/\{[\s\S]*\}/)
  if (!match) {
    throw new WorkbenchError('AI_PARSE_FAILED', 'AI 未返回合法的备考方案 JSON，请重试', 502)
  }
  let parsed
  try {
    parsed = JSON.parse(match[0])
  } catch {
    throw new WorkbenchError('AI_PARSE_FAILED', 'AI 返回的备考方案 JSON 语法损坏，请重试', 502)
  }
  if (!isPlainObject(parsed) || !Array.isArray(parsed.courses) || parsed.courses.length === 0) {
    throw new WorkbenchError('AI_PARSE_FAILED', 'AI 返回的方案缺少有效的 courses 列表，请重试', 502)
  }

  const stripControl = (s) => String(s || '').replace(/[\r\n\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  const palette = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#3b82f6', '#8b5cf6']
  const usedCodes = new Set()
  const codeAliasMap = new Map()
  const courses = parsed.courses.slice(0, 20).map((c, idx) => {
    const originalRaw = typeof c?.code === 'string' ? stripControl(c.code) : ''
    const baseCode = originalRaw ? sanitizeDirSegment(originalRaw).toUpperCase().slice(0, 18) : `SUBJ-${idx + 1}`
    let code = baseCode || `SUBJ-${idx + 1}`
    let suffix = 2
    while (usedCodes.has(code)) {
      code = `${baseCode}-${suffix}`
      suffix += 1
    }
    usedCodes.add(code)
    if (originalRaw && !codeAliasMap.has(originalRaw.toLowerCase())) {
      codeAliasMap.set(originalRaw.toLowerCase(), code)
    }
    const name = typeof c?.name === 'string' && stripControl(c.name) ? stripControl(c.name).slice(0, 80) : `科目 ${idx + 1}`
    const folder = `${sanitizeDirSegment(code)}-${sanitizeDirSegment(name)}`
    return {
      code,
      name,
      credits: typeof c?.credits === 'number' && Number.isFinite(c.credits) && c.credits >= 0 && c.credits <= 300 ? c.credits : 100,
      examTerm: typeof c?.examTerm === 'string' ? stripControl(c.examTerm).slice(0, 30) : '',
      status: 'active',
      notesDir: `02-课程笔记/${folder}`,
      cardsFile: `02-课程笔记/${folder}/背诵卡.md`,
      color: typeof c?.color === 'string' && /^#[0-9a-f]{6}$/i.test(c.color.trim()) ? c.color.trim() : palette[idx % palette.length],
    }
  })

  const mapCourseRef = (rawRef, fallback) => {
    const clean = stripControl(rawRef)
    if (!clean) return fallback
    if (clean.toUpperCase() === 'ALL' || clean.toUpperCase() === 'GENERAL' || clean.toUpperCase() === 'ENGLISH') {
      return clean.toUpperCase()
    }
    if (usedCodes.has(clean)) return clean
    const mapped = codeAliasMap.get(clean.toLowerCase())
    if (mapped) return mapped
    return fallback
  }

  // 归一化 weeklySchedule，保证每个 id 全局唯一且 courseCode 映射一致
  const weeklySchedule = {}
  const rawSched = isPlainObject(parsed.weeklySchedule) ? parsed.weeklySchedule : {}
  for (let d = 1; d <= 7; d += 1) {
    const dk = String(d)
    const arr = Array.isArray(rawSched[dk]) ? rawSched[dk].slice(0, 10) : []
    weeklySchedule[dk] = arr.map((b, idx) => ({
      id: `ai-d${d}-b${idx + 1}`,
      time: typeof b?.time === 'string' ? stripControl(b.time).slice(0, 50) : '',
      title: typeof b?.title === 'string' && stripControl(b.title) ? stripControl(b.title).slice(0, 180) : '核心学习任务',
      courseCode: mapCourseRef(b?.courseCode, courses[0]?.code || 'ALL'),
      kind: ALLOWED_KINDS.has(b?.kind) ? b.kind : 'main',
      minutes: Number.isInteger(b?.minutes) && b.minutes >= 1 && b.minutes <= 600 ? b.minutes : 60,
    }))
  }

  const rawOtBlocks = Array.isArray(parsed.overtimeFallback?.blocks) ? parsed.overtimeFallback.blocks.slice(0, 5) : []
  const otBlocks = rawOtBlocks.length > 0
    ? rawOtBlocks.map((b, idx) => ({
        id: `ai-ot-${idx + 1}`,
        time: '',
        title: typeof b?.title === 'string' && stripControl(b.title) ? stripControl(b.title).slice(0, 180) : '加班保底刷卡',
        courseCode: mapCourseRef(b?.courseCode, 'ALL'),
        kind: ALLOWED_KINDS.has(b?.kind) ? b.kind : 'review',
        minutes: Number.isInteger(b?.minutes) && b.minutes >= 1 && b.minutes <= 120 ? b.minutes : 15,
      }))
    : [{ id: 'ai-ot-1', time: '', title: '加班保底：刷今日到期背诵卡', courseCode: 'ALL', kind: 'review', minutes: 30 }]

  let examDate = todayStr
  try {
    examDate = assertStrictDate(parsed.examTarget?.examDate, 'examDate')
  } catch {
    examDate = addDays(todayStr, 180)
  }

  let planStartDate = todayStr
  try {
    planStartDate = assertStrictDate(parsed.examTarget?.planStartDate, 'planStartDate')
  } catch {
    planStartDate = todayStr
  }

  const rawDeadlines = Array.isArray(parsed.deadlines) ? parsed.deadlines.slice(0, 20) : []
  const deadlines = []
  for (let i = 0; i < rawDeadlines.length; i += 1) {
    const dl = rawDeadlines[i]
    const cleanTitle = typeof dl?.title === 'string' ? stripControl(dl.title) : ''
    if (!isPlainObject(dl) || !cleanTitle) continue
    try {
      const validDate = assertStrictDate(dl.date, 'date')
      deadlines.push({
        id: `ai-dl-${i + 1}`,
        title: cleanTitle.slice(0, 180),
        category: ALLOWED_CATEGORIES.has(dl.category) ? dl.category : 'other',
        date: validDate,
        source: typeof dl.source === 'string' ? stripControl(dl.source).slice(0, 180) : '',
        action: typeof dl.action === 'string' ? stripControl(dl.action).slice(0, 300) : '',
      })
    } catch {
      // skip malformed deadline date
    }
  }
  if (deadlines.length === 0) {
    deadlines.push({ id: 'ai-dl-exam', title: stripControl(parsed.examTarget?.label) || '目标正式考试', category: 'exam', date: examDate, source: '', action: '' })
  }

  const rules = Array.isArray(parsed.rules)
    ? parsed.rules.map((r) => (typeof r === 'string' ? stripControl(r) : '')).filter(Boolean).slice(0, 15)
    : ['保证充足睡眠，不透支状态', '加班日保底 30 分钟不断档']

  const candidate = {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    profileId: `ai-${Date.now()}`,
    title: typeof parsed.title === 'string' && stripControl(parsed.title) ? stripControl(parsed.title).slice(0, 180) : 'AI 生成备考方案',
    reviewEngine: 'fsrs',
    examTarget: {
      label: typeof parsed.examTarget?.label === 'string' && stripControl(parsed.examTarget.label) ? stripControl(parsed.examTarget.label).slice(0, 80) : '目标考期',
      examDate,
      planStartDate,
      weekStartDay: 1,
    },
    rules,
    overtimeFallback: {
      minutes: otBlocks.reduce((s, b) => s + b.minutes, 0),
      blocks: otBlocks,
    },
    courses,
    weeklySchedule,
    deadlines,
    paths: {
      mistakesFile: '03-真题与错题/错题本.md',
      weeklyLogFile: '05-进度追踪/周记录.md',
    },
  }

  return validateProfile(candidate, root)
}

export async function requireProfile(root) {
  const profile = await readProfile(root)
  if (!profile) {
    throw new WorkbenchError('PROFILE_NOT_INITIALIZED', '尚未初始化 study-profile.json', 404)
  }
  return profile
}
