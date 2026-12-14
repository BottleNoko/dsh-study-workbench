import assert from 'node:assert/strict'
import test from 'node:test'
import { computeCardMasteryScore, computeMasterySummary } from '../src/core/mastery.js'
import { createCard, getDueCards } from '../src/core/cards-store.js'
import { initProfile } from '../src/core/profile-store.js'
import { createTempStudyDir } from './helpers/fixture.js'

test('未学新卡掌握分为 null，不拉低已学考点短板', () => {
  const newCard = {
    cardId: 'aaaaaaaaaaaaaaaa',
    courseCode: '00037',
    courseName: '美学',
    tag: '第一章 美学基础',
    isDue: true,
    sm2: { repetitions: 0, intervalDays: 0, easeFactor: 2.5, dueDate: '2026-12-14', lastReviewedAt: null, lapses: 0 },
  }
  assert.equal(computeCardMasteryScore(newCard, '2026-12-14'), null)

  const studiedGoodCard = {
    cardId: 'bbbbbbbbbbbbbbbb',
    courseCode: '00037',
    courseName: '美学',
    tag: '第一章 美学基础',
    isDue: false,
    sm2: { repetitions: 3, intervalDays: 15, easeFactor: 2.5, dueDate: '2026-12-29', lastReviewedAt: '2026-12-14T08:00:00.000Z', lapses: 0 },
  }

  const profile = { courses: [{ code: '00037', name: '美学' }] }
  const summary = computeMasterySummary(profile, [newCard, studiedGoodCard], '2026-12-14')

  assert.equal(summary.coursesMastery.length, 1)
  const cm = summary.coursesMastery[0]
  assert.equal(cm.totalCount, 2)
  assert.equal(cm.studiedCount, 1)
  assert.equal(cm.newCount, 1)
  assert.equal(cm.coveragePct, 50)
  assert.ok(cm.weakestScore >= 85, `expected high score for studied card, got ${cm.weakestScore}`)
  assert.equal(cm.weakestTag, '第一章 美学基础')
})

test('FSRS 随时间衰减与 SM-2 逾期/遗忘惩罚计算准确，且按最弱考点排序', () => {
  const fsrsFresh = {
    cardId: '1111111111111111',
    courseCode: '00037',
    courseName: '美学',
    tag: '审美形态',
    isDue: false,
    sm2: { engine: 'fsrs', stability: 10, difficulty: 4, repetitions: 2, dueDate: '2026-12-24', lastReviewedAt: '2026-12-14T00:00:00.000Z', lapses: 0 },
  }
  const fsrsStale = {
    cardId: '2222222222222222',
    courseCode: '00037',
    courseName: '美学',
    tag: '审美形态',
    isDue: true,
    sm2: { engine: 'fsrs', stability: 2, difficulty: 7, repetitions: 1, dueDate: '2026-11-20', lastReviewedAt: '2026-11-18T00:00:00.000Z', lapses: 2 },
  }
  const sm2Overdue = {
    cardId: '3333333333333333',
    courseCode: '00538',
    courseName: '古代文学史（一）',
    tag: '先秦散文',
    isDue: true,
    sm2: { repetitions: 0, intervalDays: 1, easeFactor: 2.1, dueDate: '2026-12-10', lastReviewedAt: '2026-12-09T00:00:00.000Z', lapses: 3 },
  }

  const scoreFresh = computeCardMasteryScore(fsrsFresh, '2026-12-14')
  const scoreStale = computeCardMasteryScore(fsrsStale, '2026-12-14')
  const scoreSm2 = computeCardMasteryScore(sm2Overdue, '2026-12-14')

  assert.equal(scoreFresh, 100)
  assert.ok(scoreStale < 40, `expected decayed fsrs score < 40, got ${scoreStale}`)
  assert.ok(scoreSm2 <= 10, `expected heavily penalized sm2 score <= 10, got ${scoreSm2}`)

  const profile = {
    courses: [
      { code: '00037', name: '美学' },
      { code: '00538', name: '古代文学史（一）' },
    ],
  }
  const summary = computeMasterySummary(profile, [fsrsFresh, fsrsStale, sm2Overdue], '2026-12-14')
  assert.equal(summary.weakestTopics.length, 2)
  assert.equal(summary.weakestTopics[0].tag, '先秦散文')
  assert.equal(summary.weakestTopics[1].tag, '审美形态')
  assert.equal(summary.weakestTopics[1].weakestScore, scoreStale)
  assert.equal(summary.overall.weakestTopic.tag, '先秦散文')
})

test('getDueCards 支持按 tag 精准筛选定向刷卡', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-mastery-tag-')
  try {
    const profile = await initProfile(dir, { templateId: 'zhejiang-chinese-202704' })
    await createCard(dir, profile, { courseCode: '00037', tag: '审美形态', question: '优美的特征是什么？', answer: '和谐静穆。' })
    await createCard(dir, profile, { courseCode: '00037', tag: '美育理论', question: '蔡元培提出什么观点？', answer: '以美育代宗教。' })

    const filtered = await getDueCards(dir, profile, { course: '00037', tag: '审美形态', todayStr: '2026-12-14' })
    assert.equal(filtered.items.length, 1)
    assert.equal(filtered.items[0].tag, '审美形态')
    assert.equal(filtered.totalCards, 1)
  } finally {
    await cleanup()
  }
})

test('P1-01 & P2-01 & P2-06: 本地时区跨日 FSRS、非法时间戳告警、空/全未学、Top 5 截断与 state 兼容', () => {
  // 1. 构造本地 2026-12-14 00:30 的 ISO 时间戳（在 UTC+8 下为 2026-12-13T16:30:00.000Z）
  const localMidnight = new Date(2026, 11, 14, 0, 30, 0)
  const fsrsMidnight = {
    cardId: 'a1',
    courseCode: '00037',
    tag: '凌晨复习',
    isDue: false,
    sm2: { engine: 'fsrs', stability: 0.5, difficulty: 5, repetitions: 1, lastReviewedAt: localMidnight.toISOString(), lapses: 0 },
  }
  assert.equal(computeCardMasteryScore(fsrsMidnight, '2026-12-14'), 100)

  // 2. 非法 lastReviewedAt 返回 null 并产生 warning，绝不产生虚假 100 分
  const badCard = {
    cardId: 'bad1',
    courseCode: '00037',
    tag: '坏数据',
    isDue: true,
    sm2: { engine: 'fsrs', stability: 1, lastReviewedAt: 'bad-timestamp', lapses: 0 },
  }
  assert.equal(computeCardMasteryScore(badCard, '2026-12-14'), null)

  // 3. 兼容 card.state 路径的 weakCardCount 统计（P2-01）
  const compatCard = {
    cardId: 'c1',
    courseCode: '00037',
    tag: '兼容状态',
    isDue: false,
    state: { repetitions: 4, easeFactor: 2.5, dueDate: '2026-12-20', lastReviewedAt: '2026-12-14', lapses: 2 },
  }

  const profile = { courses: [{ code: '00037', name: '美学' }, { code: '00538', name: '古代文学史' }] }

  // 空卡与全未学边界
  const emptySum = computeMasterySummary(profile, [], '2026-12-14')
  assert.equal(emptySum.overall.coveragePct, 0)
  assert.equal(emptySum.overall.weakestScore, null)
  assert.equal(emptySum.coursesMastery[0].weakestDueCount, 0)

  // 6 组考点验证 Top 5 截断与 weakestDueCount（P1-02）
  const sixTopics = [1, 2, 3, 4, 5, 6].map((n) => ({
    cardId: `t${n}`,
    courseCode: '00037',
    tag: `考点${n}`,
    isDue: n === 1 ? false : true,
    sm2: { repetitions: n === 1 ? 0 : 2, easeFactor: 2.5, dueDate: '2026-12-15', lastReviewedAt: '2026-12-14', lapses: n === 1 ? 2 : 0 },
  }))
  const sum = computeMasterySummary(profile, [...sixTopics, badCard, compatCard], '2026-12-14')
  assert.equal(sum.weakestTopics.length, 5)
  assert.equal(sum.weakestTopics[0].tag, '考点1')
  assert.equal(sum.coursesMastery[0].weakestTag, '考点1')
  assert.equal(sum.coursesMastery[0].weakestDueCount, 0)
  assert.ok(sum.warnings.length >= 1, '非法时间戳应产生 warning')
  assert.ok(sum.coursesMastery[0].weakCardCount >= 2, '兼容 state.lapses>=2 应计入 weakCardCount')
})
