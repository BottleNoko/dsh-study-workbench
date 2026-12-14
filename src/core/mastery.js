import { assertStrictDate, diffDays, formatLocalDate } from './schedule.js'

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v))
}

function getCardState(card) {
  if (!card || typeof card !== 'object') return null
  const st = card.sm2 || card.state || null
  return st && typeof st === 'object' && !Array.isArray(st) ? st : null
}

/**
 * 将时间戳或 YYYY-MM-DD 字符串转换为本地学习日期（YYYY-MM-DD）。
 * - 纯日期字符串按严格日历校验；
 * - 带时间的 ISO 时间戳按本地时区换算（避免 UTC+8 凌晨复习被误判为前一天，解决 P1-01）；
 * - 非法时间戳返回 null（绝不静默回退到今天造成虚假满分）。
 */
export function toLocalStudyDate(raw) {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    try {
      return assertStrictDate(trimmed, 'date')
    } catch {
      return null
    }
  }
  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) return null
  return formatLocalDate(parsed)
}

/**
 * 计算单张背诵卡在指定日期下的掌握分（0..100 整数）。
 * - 未复习过的新卡或时间戳损坏的异常记录返回 null（与学习覆盖率分离，避免拉低或虚抬已学短板分）。
 * - 同时兼容 FSRS（实时可提取性 R(t,S)）与经典 SM-2。
 */
export function computeCardMasteryScore(card, todayStr = formatLocalDate()) {
  assertStrictDate(todayStr, 'date')
  const sm2 = getCardState(card)
  if (!sm2 || !sm2.lastReviewedAt) return null

  const lastDate = toLocalStudyDate(sm2.lastReviewedAt)
  if (!lastDate) return null

  const lapses = Number.isInteger(sm2.lapses) && sm2.lapses > 0 ? sm2.lapses : 0
  const lapsePenalty = Math.min(20, lapses * 4)

  if (sm2.engine === 'fsrs' && Number.isFinite(Number(sm2.stability)) && Number(sm2.stability) > 0) {
    const elapsedDays = Math.max(0, diffDays(lastDate, todayStr))
    const stability = Math.max(0.2, Number(sm2.stability))
    const retrievability = Math.pow(1 + elapsedDays / (9 * stability), -1)
    return clamp(Math.round(retrievability * 100 - lapsePenalty), 0, 100)
  }

  const reps = Number.isInteger(sm2.repetitions) && sm2.repetitions > 0 ? sm2.repetitions : 0
  const ef = Number.isFinite(Number(sm2.easeFactor)) ? Number(sm2.easeFactor) : 2.5
  const base = reps === 0
    ? 35
    : Math.min(95, 55 + reps * 10 + Math.min(20, Math.round((Math.max(1.3, ef) - 1.3) * 12)))

  let overdueDays = 0
  if (typeof sm2.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(sm2.dueDate)) {
    const validDue = toLocalStudyDate(sm2.dueDate)
    if (validDue && validDue < todayStr) {
      overdueDays = Math.max(0, diffDays(validDue, todayStr))
    }
  }
  const overduePenalty = Math.min(45, overdueDays * 5)
  return clamp(Math.round(base - overduePenalty - lapsePenalty), 0, 100)
}

function compareTopicsByWeakness(a, b) {
  if (a.weakestScore !== b.weakestScore) return a.weakestScore - b.weakestScore
  if (b.weakCardCount !== a.weakCardCount) return b.weakCardCount - a.weakCardCount
  if (b.dueCount !== a.dueCount) return b.dueCount - a.dueCount
  if (b.studiedCount !== a.studiedCount) return b.studiedCount - a.studiedCount
  return a.tag.localeCompare(b.tag)
}

/**
 * 按「木桶原理（最弱考点）」聚合各考点组与各科目掌握度：
 * - 已学掌握度（weakestScore）与学习覆盖率（coveragePct）严格分离；
 * - 未学新卡只计入 coveragePct 分母，不按 0 分拉低木桶短板。
 */
export function computeMasterySummary(profile, cards = [], todayStr = formatLocalDate(), options = {}) {
  assertStrictDate(todayStr, 'date')
  const topN = Number.isInteger(options.topN) && options.topN > 0 ? options.topN : 5

  const courseNameMap = new Map()
  for (const c of profile?.courses || []) {
    courseNameMap.set(c.code, c.name || c.code)
  }

  const warnings = []
  const topicMap = new Map()
  for (const card of cards) {
    const courseCode = card.courseCode || 'GENERAL'
    const courseName = card.courseName || courseNameMap.get(courseCode) || courseCode
    const tag = String(card.tag || '未分类').trim() || '未分类'
    const key = `${courseCode}\n${tag}`

    let bucket = topicMap.get(key)
    if (!bucket) {
      bucket = {
        courseCode,
        courseName,
        tag,
        totalCount: 0,
        studiedCount: 0,
        newCount: 0,
        dueCount: 0,
        weakCardCount: 0,
        weakestScore: null,
      }
      topicMap.set(key, bucket)
    }

    bucket.totalCount += 1
    if (card.isDue) bucket.dueCount += 1

    const sm2 = getCardState(card)
    const hasRawReview = Boolean(sm2 && sm2.lastReviewedAt)
    const score = computeCardMasteryScore(card, todayStr)
    if (score === null) {
      if (hasRawReview) {
        warnings.push(`卡片 ${card.cardId || card.question || '未知'} 的 lastReviewedAt 时间戳无效，已排除掌握度计算`)
      }
      bucket.newCount += 1
    } else {
      bucket.studiedCount += 1
      if (bucket.weakestScore === null || score < bucket.weakestScore) {
        bucket.weakestScore = score
      }
      const lapses = Number.isInteger(sm2?.lapses) ? sm2.lapses : 0
      if (score < 60 || lapses >= 2) {
        bucket.weakCardCount += 1
      }
    }
  }

  const allTopics = [...topicMap.values()].map((t) => ({
    ...t,
    coveragePct: t.totalCount > 0 ? Math.round((t.studiedCount / t.totalCount) * 100) : 0,
  }))

  const topicsByCourse = new Map()
  for (const t of allTopics) {
    const list = topicsByCourse.get(t.courseCode) || []
    list.push(t)
    topicsByCourse.set(t.courseCode, list)
  }

  const coursesMastery = (profile?.courses || []).map((c) => {
    const list = topicsByCourse.get(c.code) || []
    const totalCount = list.reduce((sum, t) => sum + t.totalCount, 0)
    const studiedCount = list.reduce((sum, t) => sum + t.studiedCount, 0)
    const newCount = list.reduce((sum, t) => sum + t.newCount, 0)
    const weakCardCount = list.reduce((sum, t) => sum + t.weakCardCount, 0)
    const studiedTopics = list.filter((t) => t.studiedCount > 0).sort(compareTopicsByWeakness)
    const weakest = studiedTopics[0] || null

    return {
      courseCode: c.code,
      courseName: c.name,
      totalCount,
      studiedCount,
      newCount,
      coveragePct: totalCount > 0 ? Math.round((studiedCount / totalCount) * 100) : 0,
      weakestScore: weakest ? weakest.weakestScore : null,
      weakestTag: weakest ? weakest.tag : null,
      weakestDueCount: weakest ? weakest.dueCount : 0,
      weakCardCount,
      topicsCount: list.length,
    }
  })

  const weakestTopics = allTopics
    .filter((t) => t.studiedCount > 0)
    .sort(compareTopicsByWeakness)
    .slice(0, topN)

  const totalCards = cards.length
  const studiedCards = allTopics.reduce((sum, t) => sum + t.studiedCount, 0)
  const overallWeakest = weakestTopics[0] || null

  return {
    today: todayStr,
    overall: {
      totalCards,
      studiedCards,
      coveragePct: totalCards > 0 ? Math.round((studiedCards / totalCards) * 100) : 0,
      weakestScore: overallWeakest ? overallWeakest.weakestScore : null,
      weakestTopic: overallWeakest
        ? { courseCode: overallWeakest.courseCode, courseName: overallWeakest.courseName, tag: overallWeakest.tag }
        : null,
    },
    coursesMastery,
    weakestTopics,
    warnings,
  }
}
