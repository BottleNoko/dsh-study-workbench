import { WorkbenchError } from './workspace.js'

const WEEKDAY_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const STRICT_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * 严格校验纯日期字符串 YYYY-MM-DD（拒绝 2026-02-29、2026-04-31、0099-12-31、非字符串等）
 */
export function assertStrictDate(dateStr, fieldName = 'date') {
  if (typeof dateStr !== 'string') {
    throw new WorkbenchError('INVALID_DATE', `${fieldName} 必须为 YYYY-MM-DD 字符串`, 400)
  }
  const m = STRICT_DATE_RE.exec(dateStr)
  if (!m) {
    throw new WorkbenchError('INVALID_DATE', `${fieldName} 格式必须为 YYYY-MM-DD: ${dateStr}`, 400)
  }
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  if (y < 1970 || y > 2199 || mo < 1 || mo > 12 || d < 1 || d > 31) {
    throw new WorkbenchError('INVALID_DATE', `${fieldName} 超出合法日期范围: ${dateStr}`, 400)
  }
  const utc = Date.UTC(y, mo - 1, d)
  const check = new Date(utc)
  if (check.getUTCFullYear() !== y || check.getUTCMonth() + 1 !== mo || check.getUTCDate() !== d) {
    throw new WorkbenchError('INVALID_DATE', `${fieldName} 不是真实存在的日期: ${dateStr}`, 400)
  }
  return dateStr
}

export function isValidStrictDate(dateStr) {
  try {
    assertStrictDate(dateStr)
    return true
  } catch {
    return false
  }
}

/** 将 Date 或本地当前时间格式化为 YYYY-MM-DD */
export function formatLocalDate(date = new Date()) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** 纯日期解析为 UTC 午夜毫秒，杜绝夏令时/时区偏移 */
export function parseDateUTC(dateStr) {
  assertStrictDate(dateStr)
  const [y, m, d] = dateStr.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

export function diffDays(fromDateStr, toDateStr) {
  return Math.round((parseDateUTC(toDateStr) - parseDateUTC(fromDateStr)) / 86400000)
}

export function addDays(dateStr, days) {
  if (!Number.isInteger(days)) {
    throw new WorkbenchError('INVALID_INPUT', 'days 必须为整数', 400)
  }
  const dt = new Date(parseDateUTC(dateStr) + days * 86400000)
  const y = dt.getUTCFullYear()
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const d = String(dt.getUTCDate()).padStart(2, '0')
  return assertStrictDate(`${String(y).padStart(4, '0')}-${m}-${d}`)
}

/** 返回 1..7（1=周一，7=周日） */
export function isoWeekday(dateStr) {
  const day = new Date(parseDateUTC(dateStr)).getUTCDay()
  return day === 0 ? 7 : day
}

export function weekdayCN(dateStr) {
  const day = new Date(parseDateUTC(dateStr)).getUTCDay()
  return WEEKDAY_CN[day]
}

/**
 * 计算当前周次（以 planStartDate 所在自然周为 W1，每周一至周日）
 */
export function computeWeekNo(planStartDate, todayStr) {
  assertStrictDate(planStartDate, 'planStartDate')
  assertStrictDate(todayStr, 'todayStr')
  const startDow = isoWeekday(planStartDate) // 1..7
  const week1Monday = addDays(planStartDate, -(startDow - 1))
  const delta = diffDays(week1Monday, todayStr)
  if (delta < 0) return 0
  return Math.floor(delta / 7) + 1
}

function hasDayActivity(entry) {
  if (!entry || typeof entry !== 'object') return false
  return Number(entry.focusMinutes || 0) > 0 || (Array.isArray(entry.completedBlockIds) && entry.completedBlockIds.length > 0)
}

/**
 * 计算截至 todayStr 的连续打卡天数（支持跨周、跨月、跨年）：
 * 若今天已有学习记录则从今天起往前连续计数；若今天尚未开始但昨天有记录，从昨天起往前连续计数。
 */
export function computeStreakDays(state, todayStr) {
  assertStrictDate(todayStr)
  const daily = state?.daily && typeof state.daily === 'object' ? state.daily : {}
  let cursor = hasDayActivity(daily[todayStr]) ? todayStr : addDays(todayStr, -1)
  let streak = 0
  while (streak < 3650 && hasDayActivity(daily[cursor])) {
    streak += 1
    cursor = addDays(cursor, -1)
  }
  return streak
}

export function computeTodaySummary(profile, state, todayStr = formatLocalDate()) {
  assertStrictDate(todayStr)
  const dow = isoWeekday(todayStr)
  const dayState = state?.daily?.[todayStr] || {
    overtimeMode: false,
    completedBlockIds: [],
    focusMinutes: 0,
    sessions: [],
  }
  const completedSet = new Set(dayState.completedBlockIds || [])
  const overtimeMode = dayState.overtimeMode === true

  const rawBlocks = overtimeMode
    ? (profile.overtimeFallback?.blocks || [])
    : (profile.weeklySchedule?.[String(dow)] || [])

  const blocks = rawBlocks.map((b) => ({
    ...b,
    done: completedSet.has(b.id),
  }))

  const doneCount = blocks.filter((b) => b.done).length
  const totalCount = blocks.length

  // 计算本周（周一到今天）打卡完成率与专注统计
  const monday = addDays(todayStr, -(dow - 1))
  let weekFocusMinutes = 0
  let weekActiveDays = 0
  let weekPlannedBlocks = 0
  let weekCompletedBlocks = 0

  for (let i = 0; i < dow; i += 1) {
    const d = addDays(monday, i)
    const entry = state?.daily?.[d]
    const dayDow = isoWeekday(d)
    const dayBlocks = entry?.overtimeMode === true
      ? (profile.overtimeFallback?.blocks || [])
      : (profile.weeklySchedule?.[String(dayDow)] || [])
    const dayDoneSet = new Set(Array.isArray(entry?.completedBlockIds) ? entry.completedBlockIds : [])

    weekPlannedBlocks += dayBlocks.length
    weekCompletedBlocks += dayBlocks.filter((b) => dayDoneSet.has(b.id)).length

    if (entry) {
      const mins = Number(entry.focusMinutes || 0)
      weekFocusMinutes += mins
      if (hasDayActivity(entry)) {
        weekActiveDays += 1
      }
    }
  }

  const weekCompletionRate = weekPlannedBlocks > 0
    ? Math.round((weekCompletedBlocks / weekPlannedBlocks) * 100)
    : 0
  const streakDays = computeStreakDays(state, todayStr)

  // 计算时间窗倒计时
  const deadlines = (profile.deadlines || []).map((dl) => {
    const daysLeft = diffDays(todayStr, dl.date)
    const level = daysLeft < 0 ? 'expired' : daysLeft <= 14 ? 'urgent' : daysLeft <= 45 ? 'warn' : 'normal'
    return { ...dl, daysLeft, level }
  }).sort((a, b) => a.daysLeft - b.daysLeft)

  const daysToExam = diffDays(todayStr, profile.examTarget.examDate)
  const weekNo = computeWeekNo(profile.examTarget.planStartDate, todayStr)

  return {
    date: todayStr,
    weekday: dow,
    weekdayCN: weekdayCN(todayStr),
    weekNo,
    daysToExam,
    overtimeMode,
    blocks,
    doneCount,
    totalCount,
    completionRate: totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0,
    focusMinutes: Number(dayState.focusMinutes || 0),
    sessions: dayState.sessions || [],
    weekFocusMinutes,
    weekActiveDays,
    weekCompletionRate,
    streakDays,
    deadlines,
  }
}
