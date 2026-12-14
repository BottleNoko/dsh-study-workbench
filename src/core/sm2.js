import { addDays, assertStrictDate, diffDays, formatLocalDate, isValidStrictDate } from './schedule.js'
import { WorkbenchError } from './workspace.js'

export const DEFAULT_EASE_FACTOR = 2.5
export const MIN_EASE_FACTOR = 1.3
const MAX_INTERVAL_DAYS = 3650

export function initialCardState(todayStr = formatLocalDate()) {
  assertStrictDate(todayStr, 'todayStr')
  return {
    repetitions: 0,
    intervalDays: 0,
    easeFactor: DEFAULT_EASE_FACTOR,
    dueDate: todayStr,
    lastReviewedAt: null,
    lapses: 0,
    lastQuality: null,
  }
}

export function sanitizeCardState(raw, todayStr = formatLocalDate()) {
  assertStrictDate(todayStr, 'todayStr')
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { state: initialCardState(todayStr), corrupted: Boolean(raw) }
  }
  const validDue = isValidStrictDate(raw.dueDate)
  const validRep = Number.isInteger(raw.repetitions) && raw.repetitions >= 0 && raw.repetitions <= 10000
  const validInterval = Number.isInteger(raw.intervalDays) && raw.intervalDays >= 0 && raw.intervalDays <= MAX_INTERVAL_DAYS
  const validEF = typeof raw.easeFactor === 'number' && Number.isFinite(raw.easeFactor) && raw.easeFactor >= MIN_EASE_FACTOR && raw.easeFactor <= 10
  const validLapses = Number.isInteger(raw.lapses) && raw.lapses >= 0 && raw.lapses <= 10000

  if (!validDue || !validRep || !validInterval || !validEF || !validLapses) {
    return {
      state: {
        repetitions: validRep ? raw.repetitions : 0,
        intervalDays: validInterval ? raw.intervalDays : 0,
        easeFactor: validEF ? raw.easeFactor : DEFAULT_EASE_FACTOR,
        dueDate: validDue ? raw.dueDate : todayStr,
        lastReviewedAt: typeof raw.lastReviewedAt === 'string' ? raw.lastReviewedAt : null,
        lapses: validLapses ? raw.lapses : 0,
        lastQuality: Number.isInteger(raw.lastQuality) ? raw.lastQuality : null,
      },
      corrupted: true,
    }
  }
  return { state: raw, corrupted: false }
}

/**
 * 标准 SM-2 间隔重复算法（严格遵循 SPEC.md §4.3）：
 * - quality 必须为整数 0..5（UI 映射：忘了=1, 困难=3, 良好=4, 简单=5）
 * - todayStr 必须为严格合法纯日期 YYYY-MM-DD
 * - quality < 3：repetitions=0, intervalDays=1, lapses+=1，保留原 EF 避免陷入“易度地狱”
 * - quality >= 3：rep0->1天, rep1->6天, rep>=2->round(prevInterval * prevEF), EF=max(1.3, EF + ...)
 */
export function reviewCard(prevState, quality, todayStr = formatLocalDate(), nowIso = new Date().toISOString()) {
  assertStrictDate(todayStr, 'date')
  if (typeof quality !== 'number' || !Number.isInteger(quality) || quality < 0 || quality > 5) {
    throw new WorkbenchError('INVALID_QUALITY', 'SM-2 评分必须为 0..5 的整数', 400)
  }

  const prev = prevState ? sanitizeCardState(prevState, todayStr).state : initialCardState(todayStr)
  const prevRep = prev.repetitions
  const prevInterval = prev.intervalDays
  const prevEF = Math.max(MIN_EASE_FACTOR, prev.easeFactor)
  const prevLapses = prev.lapses

  let repetitions = prevRep
  let intervalDays = 1
  let easeFactor = prevEF
  let lapses = prevLapses

  if (quality < 3) {
    repetitions = 0
    intervalDays = 1
    lapses = prevLapses + 1
  } else {
    if (prevRep === 0) {
      intervalDays = 1
    } else if (prevRep === 1) {
      intervalDays = 6
    } else {
      intervalDays = Math.min(MAX_INTERVAL_DAYS, Math.max(1, Math.round(prevInterval * prevEF)))
    }
    repetitions = prevRep + 1
    const qDiff = 5 - quality
    const nextEF = prevEF + (0.1 - qDiff * (0.08 + qDiff * 0.02))
    easeFactor = Math.max(MIN_EASE_FACTOR, Number(nextEF.toFixed(4)))
  }

  const dueDate = addDays(todayStr, intervalDays)

  return {
    repetitions,
    intervalDays,
    easeFactor,
    dueDate,
    lastReviewedAt: nowIso,
    lapses,
    lastQuality: quality,
  }
}

export function isCardDue(cardState, todayStr = formatLocalDate()) {
  assertStrictDate(todayStr, 'todayStr')
  if (!cardState || !cardState.dueDate) return true
  if (!isValidStrictDate(cardState.dueDate)) return true
  return diffDays(todayStr, cardState.dueDate) <= 0
}

/**
 * 到期队列排序：
 * 1. 逾期天数多优先（overdueDays 降序）
 * 2. 新卡优先于今日刚到期的旧卡
 * 3. 同级按 cardId 稳定排序
 */
export function sortDueCards(cards, todayStr = formatLocalDate()) {
  assertStrictDate(todayStr, 'todayStr')
  return [...cards].sort((a, b) => {
    const aDue = isValidStrictDate(a.sm2?.dueDate) ? a.sm2.dueDate : todayStr
    const bDue = isValidStrictDate(b.sm2?.dueDate) ? b.sm2.dueDate : todayStr
    const aOverdue = diffDays(aDue, todayStr)
    const bOverdue = diffDays(bDue, todayStr)
    if (aOverdue !== bOverdue) return bOverdue - aOverdue
    const aIsNew = !a.sm2?.lastReviewedAt
    const bIsNew = !b.sm2?.lastReviewedAt
    if (aIsNew !== bIsNew) return aIsNew ? -1 : 1
    return String(a.cardId).localeCompare(String(b.cardId))
  })
}
