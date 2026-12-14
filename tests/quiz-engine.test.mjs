import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import {
  appendQuizHistory,
  buildAiQuizPrompts,
  buildMistakePayloadFromQuizItem,
  generateLocalQuiz,
  gradeObjectiveAnswer,
  normalizeOptionLetters,
  parseAiQuizJson,
  parseSubjectiveGradeJson,
  readQuizHistory,
  renderPrintableQuizHtml,
} from '../src/core/quiz-engine.js'
import { createTempStudyDir } from './helpers/fixture.js'

test('客观题归一化与确定性判分准确', () => {
  assert.equal(normalizeOptionLetters('b, a '), 'AB')
  assert.equal(normalizeOptionLetters(['D', 'a', 'B']), 'ABD')

  const okSingle = gradeObjectiveAnswer('single', 'b', 'B', 2)
  assert.equal(okSingle.passed, true)
  assert.equal(okSingle.earnedScore, 2)

  const okMulti = gradeObjectiveAnswer('multiple', 'c,a', 'AC', 3)
  assert.equal(okMulti.passed, true)
  assert.equal(okMulti.earnedScore, 3)

  const badMulti = gradeObjectiveAnswer('multiple', 'A', 'AC', 3)
  assert.equal(badMulti.passed, false)
  assert.equal(badMulti.earnedScore, 0)
})

test('parseAiQuizJson 严格校验结构并拦截非法 JSON', () => {
  const validRaw = JSON.stringify({
    items: [
      {
        type: 'single',
        tag: '审美形态',
        score: 2,
        stem: '优美的核心特征是？',
        options: ['A. 粗犷', 'B. 和谐静穆', 'C. 恐怖', 'D. 荒诞'],
        answer: 'b',
        explanation: '优美强调节奏和谐。',
      },
      {
        type: 'short',
        tag: '美育',
        score: 10,
        stem: '简述美育的特征。',
        options: [],
        answer: '诉诸感性、潜移默化、能动性。',
        explanation: '答出 3 点即可。',
      },
    ],
  })
  const items = parseAiQuizJson(validRaw)
  assert.equal(items.length, 2)
  assert.equal(items[0].answer, 'B')
  assert.equal(items[1].type, 'short')

  assert.throws(() => parseAiQuizJson('普通聊天文本'), /AI_PARSE_FAILED|合法的结构化/)
  assert.throws(() => parseAiQuizJson('{"items":[{"type":"single","stem":"缺选项","options":[],"answer":"A"}]}'), /选项数量必须为 2\.\.6/)
})

test('ai_exam_mimic 提示词要求仿照真题风格原创出题不照搬原题', () => {
  const built = buildAiQuizPrompts({
    source: 'ai_exam_mimic',
    course: { code: '00037', name: '美学' },
    preset: 'quick5',
    tutorStyle: 'exam',
    kbDoc: { title: '2024年4月美学真题', content: '一、单项选择题 1. 鲍姆嘉通被称为美学之父...' },
  })
  assert.match(built.title, /仿《2024年4月美学真题》/)
  assert.match(built.userPrompt, /严禁直接照搬原题/)
  assert.match(built.systemPrompt, /实战/)
})

test('本地抽卡优先短板卡并携带 sourceCardId；历史记录 FIFO 限制 30 条', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-quiz-hist-')
  try {
    const course = { code: '00037', name: '美学' }
    const cards = [
      { cardId: '1111111111111111', courseCode: '00037', tag: '绪论', question: '强卡', answer: '答案1', isDue: false, sm2: { repetitions: 5, easeFactor: 2.5, dueDate: '2027-01-01', lastReviewedAt: '2026-12-14', lapses: 0 } },
      { cardId: '2222222222222222', courseCode: '00037', tag: '审美形态', question: '弱卡', answer: '答案2', isDue: true, sm2: { repetitions: 0, easeFactor: 2.1, dueDate: '2026-12-10', lastReviewedAt: '2026-12-09', lapses: 3 } },
    ]
    const paper = generateLocalQuiz({ source: 'local_cards', course, cards, count: 3, todayStr: '2026-12-14' })
    assert.equal(paper.items.length, 2)
    assert.equal(paper.items[0].sourceCardId, '2222222222222222')

    const payload = buildMistakePayloadFromQuizItem(course, paper.items[0], { userAnswer: '忘写了', reason: '核心点遗漏' }, '2026-12-14')
    assert.equal(payload.course, '00037 美学')
    assert.equal(payload.myAnswer, '忘写了')

    for (let i = 1; i <= 35; i += 1) {
      await appendQuizHistory(dir, { sessionId: `s_${i}`, accuracyPct: 80 })
    }
    const hist = await readQuizHistory(dir)
    assert.equal(hist.sessions.length, 30)
    assert.equal(hist.sessions[0].sessionId, 's_35')
  } finally {
    await cleanup()
  }
})

test('parseSubjectiveGradeJson 正确解析并截断分数范围', () => {
  const items = [{ id: 'q_1', maxScore: 10 }]
  const res = parseSubjectiveGradeJson(
    JSON.stringify({ grades: [{ id: 'q_1', passed: true, earnedScore: 99, hitPoints: ['点1'], missingPoints: [], feedback: '很好' }] }),
    items,
  )
  assert.equal(res[0].earnedScore, 10)
  assert.equal(res[0].passed, true)
})

test('renderPrintableQuizHtml 生成 A4 装订线试卷并防御 XSS', () => {
  const paper = {
    title: '美学<script>alert(1)</script>模拟卷',
    courseCode: '00037',
    createdAt: '2026-12-14T10:00:00.000Z',
    items: [
      { id: 'q_1', type: 'single', tag: '绪论', score: 2, stem: '题干 <b>1</b>', options: ['A. 一', 'B. 二'], answer: 'A', explanation: '解析' },
      { id: 'q_2', type: 'short', tag: '美育', score: 10, stem: '简述美育特征', options: [], answer: '三点特征', explanation: '采分点' },
    ],
  }
  const blankHtml = renderPrintableQuizHtml({ profileTitle: '浙江自考', paper, mode: 'paper' })
  assert.match(blankHtml, /@page \{ size: A4 portrait/)
  assert.match(blankHtml, /密 封 线 内 不 要 答 题/)
  assert.match(blankHtml, /ans-line/)
  assert.ok(!blankHtml.includes('<script>alert(1)</script>'))
  assert.ok(!blankHtml.includes('参考答案及采分点评分参考'))

  const ansHtml = renderPrintableQuizHtml({ profileTitle: '浙江自考', paper, answers: { q_1: 'A' }, mode: 'answer' })
  assert.match(ansHtml, /参考答案及采分点评分参考/)
  assert.match(ansHtml, /三点特征/)
})

test('P0-03 & P1-01 & P1-04 & P1-05 & P2-01..P2-03 专项回归', async () => {
  // P1-04: 非法布尔答案不可转为 'E' 得满分；答案超出选项集合/重复选项/配比不符均拒绝
  assert.throws(() => gradeObjectiveAnswer('single', true, 'E', 2), /必须为字符串/)
  assert.throws(
    () =>
      parseAiQuizJson(
        JSON.stringify({ items: [{ type: 'single', stem: '题1', options: ['A. 一', 'B. 二'], answer: 'F' }] }),
      ),
    /超出实际选项集合/,
  )
  assert.throws(
    () =>
      parseAiQuizJson(
        JSON.stringify({ items: [{ type: 'multiple', stem: '题1', options: ['A. 一', 'B. 二'], answer: 'A' }] }),
      ),
    /至少包含 2 个选项/,
  )
  assert.throws(
    () =>
      parseAiQuizJson(
        JSON.stringify({ items: [{ type: 'single', stem: '题1', options: ['A. 一', 'B. 二'], answer: 'A' }] }),
        { preset: 'objective5' },
      ),
    /题型配比不符/,
  )

  // P1-05: 非布尔 passed="false"、缺题、重复 ID 均拒绝
  assert.throws(
    () => parseSubjectiveGradeJson(JSON.stringify({ grades: [{ id: 'a', passed: 'false', earnedScore: 5 }] }), [{ id: 'a', maxScore: 10 }]),
    /严格布尔值/,
  )
  assert.throws(
    () => parseSubjectiveGradeJson(JSON.stringify({ grades: [{ id: 'a', passed: true, earnedScore: 8 }] }), [{ id: 'a', maxScore: 10 }, { id: 'b', maxScore: 10 }]),
    /缺少部分主观题/,
  )

  // P1-01 & P2-02: 成绩字段 HTML 注入防御 + 异构分值不报假均分 + answersMap/resultsMap 别名支持
  const paper = {
    title: '安全打印测试',
    courseCode: '00037',
    items: [
      { id: 'q_1', type: 'single', score: 2, stem: '题1', options: ['A. 1', 'B. 2'], answer: 'A' },
      { id: 'q_2', type: 'single', score: 4, stem: '题2', options: ['A. 1', 'B. 2'], answer: 'B' },
    ],
  }
  const html = renderPrintableQuizHtml({
    paper,
    answersMap: { q_1: 'A' },
    resultsMap: { q_1: { passed: true, earnedScore: '<b>marker</b>', maxScore: '<i>2</i>' } },
    mode: 'answer',
  })
  assert.ok(!html.includes('<b>marker</b>'))
  assert.ok(!html.includes('<i>2</i>'))
  assert.ok(!html.includes('每小题 3 分'), '异构分值不应显示误导性平均分')

  // P0-03: 损坏的未来版本 quiz-history.json 拒绝覆盖并保留原文件字节
  const { dir, cleanup } = await createTempStudyDir('zikao-hist-corrupt-')
  try {
    await mkdir(join(dir, '.workbench'), { recursive: true })
    const rawCorrupt = '{"schemaVersion":2,"sessions":{"old":{}}}\n'
    const histPath = join(dir, '.workbench/quiz-history.json')
    await writeFile(histPath, rawCorrupt, 'utf8')
    await assert.rejects(() => readQuizHistory(dir), /QUIZ_HISTORY_CORRUPTED|结构异常/)
    await assert.rejects(() => appendQuizHistory(dir, { sessionId: 'x' }), /QUIZ_HISTORY_CORRUPTED|结构异常/)
    assert.equal(await readFile(histPath, 'utf8'), rawCorrupt)
  } finally {
    await cleanup()
  }
})
