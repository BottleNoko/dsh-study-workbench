import assert from 'node:assert/strict'
import test from 'node:test'
import { buildAiDiagnosePrompt, computeAnalyticsSummary } from '../src/core/analytics.js'

test('computeAnalyticsSummary 准确计算 90 天热力图、最长连打、测验走势、失分原因与 30 天分科投入', () => {
  const profile = {
    title: '浙江自考',
    examTarget: { label: '2027.4 首考', examDate: '2027-04-10' },
    courses: [
      { code: '00037', name: '美学', color: '#6366f1' },
      { code: '00538', name: '古代文学史', color: '#10b981' },
    ],
  }
  const state = {
    daily: {
      '2026-12-10': { focusMinutes: 30, completedBlockIds: ['b1'], overtimeMode: true, sessions: [{ courseCode: '00037', minutes: 30 }] },
      '2026-12-11': { focusMinutes: 75, completedBlockIds: ['b1', 'b2'], overtimeMode: false, sessions: [{ courseCode: '00037', minutes: 75 }] },
      '2026-12-12': { focusMinutes: 130, completedBlockIds: ['b1'], overtimeMode: false, sessions: [{ courseCode: '00538', minutes: 130 }] },
      '2026-12-14': { focusMinutes: 20, completedBlockIds: [], overtimeMode: false, sessions: [{ courseCode: '00037', minutes: 20 }] },
    },
  }
  const mistakes = [
    { courseCode: '00037', reason: '概念混淆' },
    { courseCode: '00037', reason: '概念混淆' },
    { courseCode: '00538', reason: '漏采分点' },
  ]
  const quizHistory = [
    { sessionId: 'q2', date: '2026-12-14', courseCode: '00037', courseName: '美学', title: '二测', accuracyPct: 85, earnedScore: 17, totalScore: 20, wrongCount: 1 },
    { sessionId: 'q1', date: '2026-12-12', courseCode: '00037', courseName: '美学', title: '一测', accuracyPct: 60, earnedScore: 12, totalScore: 20, wrongCount: 2 },
  ]

  const summary = computeAnalyticsSummary({
    profile,
    state,
    mistakes,
    quizHistory,
    todayStr: '2026-12-14',
    days: 90,
  })

  assert.equal(summary.heatmap.length, 90)
  assert.equal(summary.heatmap[summary.heatmap.length - 1].date, '2026-12-14')
  assert.equal(summary.stats.activeDays, 4)
  assert.equal(summary.stats.longestStreakDays, 3)
  assert.equal(summary.stats.totalFocusMinutes, 255)
  assert.equal(summary.stats.overtimeDays, 1)
  assert.equal(summary.stats.avgQuizAccuracy, 73)
  assert.equal(summary.quizTrend[0].sessionId, 'q1')
  assert.equal(summary.quizTrend[1].sessionId, 'q2')
  assert.equal(summary.reasonBreakdown[0].reason, '概念混淆')
  assert.equal(summary.reasonBreakdown[0].count, 2)
  assert.equal(summary.courseFocus30d[0].courseCode, '00538')
  assert.equal(summary.courseFocus30d[0].minutes, 130)

  const diag = buildAiDiagnosePrompt({
    profile,
    analytics: summary,
    masterySummary: { weakestTopics: [{ courseName: '美学', tag: '审美形态', weakestScore: 31, weakCardCount: 1 }] },
    tutorStyle: 'exam',
  })
  assert.match(diag.systemPrompt, /实战/)
  assert.match(diag.userPrompt, /概念混淆/)
})

test('computeAnalyticsSummary 空数据安全返回且不抛错', () => {
  const summary = computeAnalyticsSummary({
    profile: { courses: [] },
    state: null,
    mistakes: [],
    quizHistory: [],
    todayStr: '2026-12-14',
    days: 30,
  })
  assert.equal(summary.heatmap.length, 30)
  assert.equal(summary.stats.activeDays, 0)
  assert.equal(summary.stats.avgQuizAccuracy, null)
  assert.deepEqual(summary.reasonBreakdown, [])
})

test('v1.4.0 审计回归: days 严格范围校验、0分钟打卡 level=0、跨年90天窗口与损坏 quizHistory 过滤', () => {
  // P1-09: 非法 days 被拒绝
  assert.throws(
    () => computeAnalyticsSummary({ profile: { courses: [] }, state: {}, mistakes: [], quizHistory: [], todayStr: '2026-01-15', days: 7 }),
    /days/,
  )

  // P1-09 + P1-10 + P2-02: 跨年窗口 + 0 分钟完成块 level===0 + 损坏空对象 {} 被忽略
  const summary = computeAnalyticsSummary({
    profile: { courses: [{ code: '00037', name: '美学' }] },
    state: {
      daily: {
        '2025-12-31': { focusMinutes: 0, completedBlockIds: ['b1'], overtimeMode: false, sessions: [] },
        '2026-01-01': { focusMinutes: 45, completedBlockIds: ['b1'], overtimeMode: false, sessions: [{ courseCode: '00037', minutes: 45 }] },
      },
    },
    mistakes: [],
    quizHistory: [
      {},
      { sessionId: 'bad' },
      { sessionId: 'ok1', date: '2026-01-10', courseCode: '00037', courseName: '美学', title: '跨年测验', accuracyPct: 80, earnedScore: 16, totalScore: 20, wrongCount: 1 },
    ],
    todayStr: '2026-01-15',
    days: 90,
  })

  assert.equal(summary.heatmap.length, 90)
  assert.equal(summary.heatmap[0].date, '2025-10-18')
  assert.equal(summary.heatmap[summary.heatmap.length - 1].date, '2026-01-15')
  const dec31 = summary.heatmap.find((d) => d.date === '2025-12-31')
  const jan01 = summary.heatmap.find((d) => d.date === '2026-01-01')
  assert.equal(dec31.level, 0)
  assert.equal(jan01.level, 2)
  assert.equal(summary.stats.activeDays, 2)
  assert.equal(summary.quizTrend.length, 1)
  assert.equal(summary.quizTrend[0].sessionId, 'ok1')
  assert.equal(summary.stats.avgQuizAccuracy, 80)
})
