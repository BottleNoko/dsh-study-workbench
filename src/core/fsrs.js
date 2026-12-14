import { addDays, assertStrictDate, diffDays, formatLocalDate } from './schedule.js'
import { WorkbenchError } from './workspace.js'

/**
 * 零依赖轻量 FSRS（DSR 模型：Difficulty 难度 1..10, Stability 稳定度天数, Retrievability 可提取性）
 * 目标记忆保留率 R = 0.9；评分沿用工作台统一 0..5 整数并映射为 FSRS 1..4 档：
 *   0/1 -> 1 (Again 忘了), 2/3 -> 2 (Hard 困难), 4 -> 3 (Good 良好), 5 -> 4 (Easy 简单)
 */
const TARGET_RETENTION = 0.9
const MAX_INTERVAL_DAYS = 3650
const INIT_STABILITY = { 1: 0.5, 2: 1.5, 3: 3.0, 4: 6.0 }
const INIT_DIFFICULTY = { 1: 7.5, 2: 6.0, 3: 5.0, 4: 3.5 }

function mapQualityToGrade(quality) {
  if (quality <= 1) return 1
  if (quality <= 3) return 2
  if (quality === 4) return 3
  return 4
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v))
}

export function reviewCardFsrs(prevState, quality, todayStr = formatLocalDate(), nowIso = new Date().toISOString()) {
  assertStrictDate(todayStr, 'date')
  if (typeof quality !== 'number' || !Number.isInteger(quality) || quality < 0 || quality > 5) {
    throw new WorkbenchError('INVALID_QUALITY', '评分必须为 0..5 的整数', 400)
  }

  const grade = mapQualityToGrade(quality)
  const isFirst = !prevState || !prevState.lastReviewedAt || !Number.isFinite(prevState.stability)
  const prevRep = Number.isInteger(prevState?.repetitions) ? prevState.repetitions : 0
  const prevLapses = Number.isInteger(prevState?.lapses) ? prevState.lapses : 0
  const prevEF = Number.isFinite(prevState?.easeFactor) ? prevState.easeFactor : 2.5

  let stability
  let difficulty
  let repetitions
  let lapses = prevLapses

  if (isFirst) {
    stability = INIT_STABILITY[grade]
    difficulty = INIT_DIFFICULTY[grade]
    repetitions = grade === 1 ? 0 : 1
    if (grade === 1) lapses += 1
  } else {
    const prevS = clamp(Number(prevState.stability), 0.2, MAX_INTERVAL_DAYS)
    const prevD = clamp(Number(prevState.difficulty ?? 5.0), 1.0, 10.0)
    let lastDate = todayStr
    if (typeof prevState.lastReviewedAt === 'string' && prevState.lastReviewedAt.trim()) {
      const trimmed = prevState.lastReviewedAt.trim()
      if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        lastDate = trimmed
      } else {
        const parsed = new Date(trimmed)
        if (!Number.isNaN(parsed.getTime())) lastDate = formatLocalDate(parsed)
      }
    }
    const elapsedDays = Math.max(0, diffDays(lastDate, todayStr))
    // 遗忘曲线可提取性 R(t, S) = (1 + t / (9 * S))^-1
    const retrievability = Math.pow(1 + elapsedDays / (9 * prevS), -1)

    // 难度均值回归更新
    const deltaD = -0.6 * (grade - 3)
    difficulty = clamp(Number((prevD + deltaD + 0.05 * (5.0 - prevD)).toFixed(4)), 1.0, 10.0)

    if (grade === 1) {
      // 遗忘：稳定度衰减，重置连对次数
      stability = clamp(Number((Math.max(0.5, prevS * 0.35)).toFixed(4)), 0.5, MAX_INTERVAL_DAYS)
      repetitions = 0
      lapses += 1
    } else {
      const hardPenalty = grade === 2 ? 0.8 : 1.0
      const easyBonus = grade === 4 ? 1.35 : 1.0
      const growth = 1 + 0.9 * (11 - difficulty) * Math.pow(prevS, -0.15) * (Math.exp(1 - retrievability) - 0.15) * hardPenalty * easyBonus
      stability = clamp(Number((prevS * Math.max(1.1, growth)).toFixed(4)), 0.5, MAX_INTERVAL_DAYS)
      repetitions = prevRep + 1
    }
  }

  // 反解目标保留率 R=0.9 对应的天数间隔：I = 9 * S * (1/R - 1) = S
  const intervalDays = grade === 1
    ? 1
    : clamp(Math.max(1, Math.round(9 * stability * (1 / TARGET_RETENTION - 1))), 1, MAX_INTERVAL_DAYS)
  const dueDate = addDays(todayStr, intervalDays)

  return {
    engine: 'fsrs',
    repetitions,
    intervalDays,
    easeFactor: prevEF,
    stability: Number(stability.toFixed(2)),
    difficulty: Number(difficulty.toFixed(2)),
    dueDate,
    lastReviewedAt: nowIso,
    lapses,
    lastQuality: quality,
  }
}
