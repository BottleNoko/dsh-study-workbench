import { getTutorStyleInstruction, resolveTutorStyle } from './prompt-builder.js'
import { addDays, assertStrictDate, formatLocalDate, isoWeekday } from './schedule.js'
import { WorkbenchError } from './workspace.js'

function heatLevel(focusMinutes) {
  if (focusMinutes >= 120) return 4
  if (focusMinutes >= 60) return 3
  if (focusMinutes >= 25) return 2
  if (focusMinutes > 0) return 1
  return 0
}

/**
 * 纯本地复盘与趋势统计聚合（零外部依赖）。
 */
export function computeAnalyticsSummary({
  profile,
  state,
  mistakes = [],
  quizHistory = [],
  todayStr = formatLocalDate(),
  days = 90,
  courseCode = '',
}) {
  assertStrictDate(todayStr, 'date')
  if (!Number.isInteger(days) || days < 30 || days > 180) {
    throw new WorkbenchError('INVALID_INPUT', 'days 必须为 30..180 的整数', 400)
  }
  const cleanCourse = typeof courseCode === 'string' ? courseCode.trim() : ''
  const dailyMap = state && typeof state === 'object' && state.daily && typeof state.daily === 'object' ? state.daily : {}

  // 1. 近 N 天学习热力图
  const heatmap = []
  let totalFocusMinutes = 0
  let activeDays = 0
  let overtimeDays = 0
  let longestStreakDays = 0
  let curStreak = 0

  for (let i = days - 1; i >= 0; i -= 1) {
    const date = addDays(todayStr, -i)
    const entry = Object.hasOwn(dailyMap, date) ? dailyMap[date] : null
    const rawMins = entry?.focusMinutes
    const focusMinutes = typeof rawMins === 'number' && Number.isFinite(rawMins) && rawMins > 0 && rawMins <= 1440
      ? Math.round(rawMins)
      : 0
    const completedBlocks = Array.isArray(entry?.completedBlockIds) ? entry.completedBlockIds.length : 0
    const overtimeMode = entry?.overtimeMode === true
    const level = heatLevel(focusMinutes)
    const active = focusMinutes > 0 || completedBlocks > 0

    totalFocusMinutes += focusMinutes
    if (active) {
      activeDays += 1
      curStreak += 1
      if (curStreak > longestStreakDays) longestStreakDays = curStreak
    } else {
      curStreak = 0
    }
    if (overtimeMode) overtimeDays += 1

    heatmap.push({
      date,
      weekday: isoWeekday(date),
      focusMinutes,
      completedBlocks,
      overtimeMode,
      level,
    })
  }

  // 2. 模拟测验得分率走势（最近 20 场有效记录，按时间正序）
  const filteredQuiz = (Array.isArray(quizHistory) ? quizHistory : [])
    .filter(
      (s) =>
        s &&
        typeof s === 'object' &&
        typeof s.sessionId === 'string' &&
        s.sessionId.trim() &&
        typeof s.accuracyPct === 'number' &&
        Number.isFinite(s.accuracyPct) &&
        (!cleanCourse || s.courseCode === cleanCourse),
    )
    .slice(0, 20)
    .reverse()
    .map((s) => ({
      sessionId: s.sessionId,
      date: typeof s.date === 'string' ? s.date : '',
      courseCode: typeof s.courseCode === 'string' ? s.courseCode : '',
      courseName: typeof s.courseName === 'string' ? s.courseName : (s.courseCode || ''),
      title: typeof s.title === 'string' && s.title.trim() ? s.title.trim() : '模拟测验',
      accuracyPct: Math.max(0, Math.min(100, Math.round(s.accuracyPct))),
      earnedScore: typeof s.earnedScore === 'number' && Number.isFinite(s.earnedScore) ? s.earnedScore : 0,
      totalScore: typeof s.totalScore === 'number' && Number.isFinite(s.totalScore) ? s.totalScore : 0,
      wrongCount: typeof s.wrongCount === 'number' && Number.isFinite(s.wrongCount) ? s.wrongCount : 0,
    }))

  // 3. 高频失分原因 Top 8（归一化聚合）
  const filteredMistakes = (Array.isArray(mistakes) ? mistakes : [])
    .filter((m) => m && typeof m === 'object' && (!cleanCourse || m.courseCode === cleanCourse))
  const reasonCounts = new Map()
  for (const m of filteredMistakes) {
    const rawReason = String(m.reason || '').trim().replace(/\s+/g, ' ').slice(0, 40) || '未填写原因'
    reasonCounts.set(rawReason, (reasonCounts.get(rawReason) || 0) + 1)
  }
  const totalMistakes = filteredMistakes.length
  const reasonBreakdown = [...reasonCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([reason, count]) => ({
      reason,
      count,
      pct: totalMistakes > 0 ? Math.round((count / totalMistakes) * 100) : 0,
    }))

  // 4. 近 30 天各科专注时长分布
  const courseMap = new Map((profile?.courses || []).map((c) => [c.code, c]))
  const focusByCourse = new Map()
  let total30d = 0
  for (let i = 0; i < 30; i += 1) {
    const date = addDays(todayStr, -i)
    const entry = Object.hasOwn(dailyMap, date) ? dailyMap[date] : null
    const sessions = Array.isArray(entry?.sessions) ? entry.sessions : []
    for (const sess of sessions) {
      const mins = Number(sess?.minutes || 0)
      if (!Number.isFinite(mins) || mins <= 0) continue
      const code = String(sess?.courseCode || 'GENERAL').trim() || 'GENERAL'
      focusByCourse.set(code, (focusByCourse.get(code) || 0) + mins)
      total30d += mins
    }
  }
  const courseFocus30d = [...focusByCourse.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([code, minutes]) => {
      const meta = courseMap.get(code)
      return {
        courseCode: code,
        courseName: meta?.name || (code === 'GENERAL' ? '通用专注' : code),
        color: meta?.color || '#6366f1',
        minutes: Math.round(minutes),
        pct: total30d > 0 ? Math.round((minutes / total30d) * 100) : 0,
      }
    })

  return {
    today: todayStr,
    days,
    courseCode: cleanCourse,
    stats: {
      totalFocusMinutes,
      totalFocusHours: Number((totalFocusMinutes / 60).toFixed(1)),
      activeDays,
      longestStreakDays,
      overtimeDays,
      totalMistakes,
      quizCount: filteredQuiz.length,
      avgQuizAccuracy: filteredQuiz.length > 0
        ? Math.round(filteredQuiz.reduce((sum, q) => sum + q.accuracyPct, 0) / filteredQuiz.length)
        : null,
    },
    heatmap,
    quizTrend: filteredQuiz,
    reasonBreakdown,
    courseFocus30d,
  }
}

export function buildAiDiagnosePrompt({ profile, analytics, masterySummary, tutorStyle = 'direct' }) {
  const style = resolveTutorStyle(tutorStyle)
  const styleInst = getTutorStyleInstruction(style)
  const weakLines = (masterySummary?.weakestTopics || [])
    .slice(0, 5)
    .map((t, i) => `${i + 1}. ${t.courseName} · ${t.tag}（木桶短板 ${t.weakestScore} 分，薄弱卡 ${t.weakCardCount} 张）`)
    .join('\n') || '（暂无已学短板考点）'

  const reasonLines = (analytics.reasonBreakdown || [])
    .slice(0, 5)
    .map((r, i) => `${i + 1}. ${r.reason}（${r.count} 次，占 ${r.pct}%）`)
    .join('\n') || '（暂无错题失分统计）'

  const quizLines = (analytics.quizTrend || [])
    .slice(-5)
    .map((q) => `- ${q.date} ${q.title}：${q.accuracyPct}%（${q.earnedScore}/${q.totalScore} 分）`)
    .join('\n') || '（近期暂无模拟测验记录）'

  const systemPrompt = [
    '你是严谨、结论先行、一眼看懂重点的备考复盘教练。',
    '输出规范：严格控制在 350 字以内；禁止使用 Markdown 表格（|---|）和 --- 分隔线；不要写客套开场白或空泛鸡汤；每个要点不超过 2 句话，用 **加粗** 突出核心结论与数字。',
    styleInst,
  ].join('')

  const userPrompt = [
    `【备考方案】${profile.title}（目标：${profile.examTarget.label}，考试日期：${profile.examTarget.examDate}）`,
    `【近 ${analytics.days} 天投入】活跃 ${analytics.stats.activeDays} 天，累计专注 ${analytics.stats.totalFocusHours} 小时，最长连打 ${analytics.stats.longestStreakDays} 天，加班保底 ${analytics.stats.overtimeDays} 天。`,
    '',
    '【木桶短板 Top 5 考点】',
    weakLines,
    '',
    '【高频失分原因 Top 5】',
    reasonLines,
    '',
    '【最近模拟测验走势】',
    quizLines,
    '',
    '请严格按以下 3 个二级标题输出精炼诊断（总字数 <= 350 字）：',
    '## 一句话核心诊断',
    '（1 句话直指当前最核心的问题与投入产出状态）',
    '## 关键短板与失分病根',
    '- 用 2~3 条短句点出最拖后腿的短板或高频错因',
    '## 下周立刻执行的 3 个量化动作',
    '1. 具体到科目 + 分钟数/题量 + 验收标准',
    '2. ...',
    '3. ...',
  ].join('\n')

  return { systemPrompt, userPrompt, tutorStyle: style }
}
