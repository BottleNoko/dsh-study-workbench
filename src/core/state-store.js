import { readJsonIfExists, updateFileAtomic } from './atomic-fs.js'
import { assertStrictDate } from './schedule.js'
import { resolveSafePath, WorkbenchError } from './workspace.js'

export const STATE_REL_PATH = '.workbench/state.json'
const ALLOWED_MODES = new Set(['pomodoro', 'stopwatch'])

function defaultState() {
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    daily: {},
  }
}

function ensureDaily(state, dateStr) {
  if (!state.daily || typeof state.daily !== 'object' || Array.isArray(state.daily)) {
    state.daily = {}
  }
  if (!Object.hasOwn(state.daily, dateStr)) {
    state.daily[dateStr] = {
      overtimeMode: false,
      completedBlockIds: [],
      focusMinutes: 0,
      sessions: [],
    }
  }
  return state.daily[dateStr]
}

export function assertDateStr(dateStr) {
  return assertStrictDate(dateStr, 'date')
}

export async function readState(root) {
  const filePath = resolveSafePath(root, STATE_REL_PATH)
  const data = await readJsonIfExists(filePath)
  if (!data || typeof data !== 'object' || Array.isArray(data)) return defaultState()
  return data
}

async function mutateState(root, mutator) {
  const filePath = resolveSafePath(root, STATE_REL_PATH)
  let result = null
  await updateFileAtomic(filePath, (raw) => {
    const state = raw ? JSON.parse(raw) : defaultState()
    result = mutator(state)
    state.updatedAt = new Date().toISOString()
    return `${JSON.stringify(state, null, 2)}\n`
  })
  return result
}

export async function setOvertimeMode(root, dateStr, enabled) {
  assertDateStr(dateStr)
  if (typeof enabled !== 'boolean') {
    throw new WorkbenchError('INVALID_INPUT', 'enabled 必须为布尔值', 400)
  }
  return mutateState(root, (state) => {
    const day = ensureDaily(state, dateStr)
    day.overtimeMode = enabled
    return { date: dateStr, ...day }
  })
}

export async function toggleBlockCheckin(root, dateStr, blockId, done) {
  assertDateStr(dateStr)
  if (typeof blockId !== 'string' || !blockId.trim() || blockId.trim().length > 100) {
    throw new WorkbenchError('INVALID_INPUT', 'blockId 必须为 1..100 字的非空字符串', 400)
  }
  if (typeof done !== 'boolean') {
    throw new WorkbenchError('INVALID_INPUT', 'done 必须为布尔值', 400)
  }
  return mutateState(root, (state) => {
    const day = ensureDaily(state, dateStr)
    const set = new Set(Array.isArray(day.completedBlockIds) ? day.completedBlockIds : [])
    if (done) set.add(blockId.trim())
    else set.delete(blockId.trim())
    day.completedBlockIds = [...set]
    return { date: dateStr, ...day }
  })
}

function validateFocusPayload(session) {
  if (!session || typeof session !== 'object' || Array.isArray(session)) {
    throw new WorkbenchError('INVALID_INPUT', '专注参数必须为对象', 400)
  }
  if (typeof session.minutes !== 'number' || !Number.isInteger(session.minutes) || session.minutes < 1 || session.minutes > 600) {
    throw new WorkbenchError('INVALID_INPUT', '专注分钟数必须为 1..600 的整数', 400)
  }
  const mode = session.mode === undefined ? 'pomodoro' : session.mode
  if (typeof mode !== 'string' || !ALLOWED_MODES.has(mode)) {
    throw new WorkbenchError('INVALID_INPUT', 'mode 必须为 pomodoro 或 stopwatch', 400)
  }
  const courseCode = session.courseCode === undefined ? 'GENERAL' : session.courseCode
  if (typeof courseCode !== 'string' || !courseCode.trim() || courseCode.trim().length > 40) {
    throw new WorkbenchError('INVALID_INPUT', 'courseCode 必须为 1..40 字字符串', 400)
  }
  const note = session.note === undefined ? '' : session.note
  if (typeof note !== 'string' || note.trim().length > 300) {
    throw new WorkbenchError('INVALID_INPUT', 'note 必须为不超过 300 字的字符串', 400)
  }
  return {
    minutes: session.minutes,
    mode,
    courseCode: courseCode.trim(),
    note: note.trim(),
  }
}

export async function recordFocusSession(root, dateStr, session) {
  assertDateStr(dateStr)
  const valid = validateFocusPayload(session)

  return mutateState(root, (state) => {
    const day = ensureDaily(state, dateStr)
    const entry = {
      id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      courseCode: valid.courseCode,
      mode: valid.mode,
      minutes: valid.minutes,
      note: valid.note,
      completedAt: new Date().toISOString(),
    }
    if (!Array.isArray(day.sessions)) day.sessions = []
    day.sessions.push(entry)
    day.focusMinutes = Number(day.focusMinutes || 0) + valid.minutes
    return { date: dateStr, session: entry, focusMinutes: day.focusMinutes }
  })
}

/**
 * 单事务原子执行「任务块打卡 + 专注记录」（供 CLI 组合打卡使用，解决 P1-16）。
 */
export async function applyCheckinTransaction(root, dateStr, { blockId, done, focus }) {
  assertDateStr(dateStr)
  let cleanBlockId = null
  if (blockId !== undefined) {
    if (typeof blockId !== 'string' || !blockId.trim() || blockId.trim().length > 100) {
      throw new WorkbenchError('INVALID_INPUT', 'blockId 无效', 400)
    }
    if (typeof done !== 'boolean') {
      throw new WorkbenchError('INVALID_INPUT', 'done 必须为布尔值', 400)
    }
    cleanBlockId = blockId.trim()
  }
  const validFocus = focus !== undefined ? validateFocusPayload(focus) : null
  if (!cleanBlockId && !validFocus) {
    throw new WorkbenchError('INVALID_INPUT', '至少需要 blockId 或 focus 参数', 400)
  }

  return mutateState(root, (state) => {
    const day = ensureDaily(state, dateStr)
    const out = {}
    if (cleanBlockId) {
      const set = new Set(Array.isArray(day.completedBlockIds) ? day.completedBlockIds : [])
      if (done) set.add(cleanBlockId)
      else set.delete(cleanBlockId)
      day.completedBlockIds = [...set]
      out.checkin = { date: dateStr, ...day }
    }
    if (validFocus) {
      const entry = {
        id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        courseCode: validFocus.courseCode,
        mode: validFocus.mode,
        minutes: validFocus.minutes,
        note: validFocus.note,
        completedAt: new Date().toISOString(),
      }
      if (!Array.isArray(day.sessions)) day.sessions = []
      day.sessions.push(entry)
      day.focusMinutes = Number(day.focusMinutes || 0) + validFocus.minutes
      out.focus = { date: dateStr, session: entry, focusMinutes: day.focusMinutes }
    }
    return out
  })
}
