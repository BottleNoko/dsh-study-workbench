import assert from 'node:assert/strict'
import test from 'node:test'
import { parseAiQuizJson } from '../src/core/quiz-engine.js'
import {
  buildExamPaperParsePrompt,
  buildQuizPaperFromExamPaper,
  deleteExamPaper,
  getExamPaper,
  listExamPapers,
  parseAiExamPaperDraft,
  saveExamPaper,
  validateExamPaper,
} from '../src/core/exam-papers.js'
import { createTempStudyDir } from './helpers/fixture.js'

test('validateExamPaper 严格拦截路径穿越、换行注入与非法客观题答案', () => {
  assert.throws(
    () =>
      validateExamPaper({
        paperId: '../escape',
        title: '非法 ID',
        courseCode: '00037',
        items: [{ type: 'short', stem: '题1', answer: '答1', score: 10 }],
      }),
    /paperId/,
  )
  assert.throws(
    () =>
      validateExamPaper({
        title: '标题含\n换行',
        courseCode: '00037',
        items: [{ type: 'short', stem: '题1', answer: '答1', score: 10 }],
      }),
    /单行文本|换行/,
  )
  assert.throws(
    () =>
      validateExamPaper({
        title: '单选多答案',
        courseCode: '00037',
        items: [{ type: 'single', stem: '题1', options: ['A. 1', 'B. 2'], answer: 'AB', score: 2 }],
      }),
    /只能包含 1 个选项字母/,
  )
})

test('真题原卷库支持原子保存、防覆盖 409、聚合刷卷统计、转测验卷与删除', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-ep-')
  try {
    const saved = await saveExamPaper(dir, {
      paperId: 'ep_202404_00037',
      title: '2024年4月美学真题',
      courseCode: '00037',
      courseName: '美学',
      year: '2024.04',
      durationMinutes: 150,
      sourceType: 'json_import',
      items: [
        { id: 'q_1', section: '一、单项选择题', type: 'single', tag: '审美形态', score: 2, stem: '优美的核心特征是？', options: ['A. 和谐静穆', 'B. 粗犷宏伟'], answer: 'A' },
        { id: 'q_2', section: '二、简答题', type: 'short', tag: '审美经验', score: 10, stem: '简述审美经验的非功利性。', answer: '不追求直接实用功利。' },
      ],
    })
    assert.equal(saved.totalScore, 12)

    // 未传 overwrite=true 时同 paperId 返回 409
    await assert.rejects(
      () => saveExamPaper(dir, saved, { overwrite: false }),
      (err) => err?.code === 'PAPER_EXISTS' && err?.status === 409,
    )

    const loaded = await getExamPaper(dir, 'ep_202404_00037')
    assert.equal(loaded.items.length, 2)

    const listed = await listExamPapers(dir, {
      quizHistory: {
        sessions: [
          { source: 'exam_paper', sourcePaperId: 'ep_202404_00037', date: '2026-12-14', accuracyPct: 90 },
          { source: 'exam_paper', sourcePaperId: 'ep_202404_00037', date: '2026-12-10', accuracyPct: 75 },
        ],
      },
    })
    assert.equal(listed.items.length, 1)
    assert.equal(listed.items[0].attemptCount, 2)
    assert.equal(listed.items[0].lastAccuracyPct, 90)
    assert.equal(listed.items[0].bestAccuracyPct, 90)

    const quizPaper = buildQuizPaperFromExamPaper(loaded)
    assert.equal(quizPaper.source, 'exam_paper')
    assert.equal(quizPaper.sourcePaperId, 'ep_202404_00037')
    assert.equal(quizPaper.items.length, 2)

    await deleteExamPaper(dir, 'ep_202404_00037')
    await assert.rejects(() => getExamPaper(dir, 'ep_202404_00037'), (err) => err?.status === 404)
  } finally {
    await cleanup()
  }
})

test('buildExamPaperParsePrompt 与 parseAiExamPaperDraft 兼容围栏与题型别名归一化', () => {
  const course = { code: '00037', name: '美学' }
  const prompt = buildExamPaperParsePrompt({
    rawText: '2024年4月美学真题：1. 优美的主要特征是什么？A. 和谐静穆 B. 痛感。答案：A。2. 简述崇高的审美特征。',
    course,
    title: '2024.04 真题',
    year: '2024.04',
  })
  assert.match(prompt.userPrompt, /00037 美学/)

  const draft = parseAiExamPaperDraft(
    '```json\n' +
      JSON.stringify({
        title: '2024.04 真题',
        year: '2024.04',
        durationMinutes: 150,
        items: [
          { type: 'single_choice', stem: '优美特征', options: ['A. 和谐', 'B. 粗犷'], answer: 'a', score: 2 },
          { type: 'multi', stem: '审美形态包括', options: ['A. 优美', 'B. 崇高', 'C. 悲剧'], answer: 'ABC', score: 3 },
          { type: 'essay', stem: '论述审美活动', answer: '要点1；要点2', score: 15 },
        ],
      }) +
      '\n```',
    { course, sourceType: 'pasted_text' },
  )
  assert.equal(draft.items.length, 3)
  assert.equal(draft.items[0].type, 'single')
  assert.equal(draft.items[0].answer, 'A')
  assert.equal(draft.items[1].type, 'multiple')
  assert.equal(draft.items[2].type, 'short')
  assert.equal(draft.totalScore, 20)
})

test('v1.5.0 审计回归: score=0.1/越界选项答案拦截、题型别名与keyPoints兼容、A4打印保留原卷大题顺序、updatedAt稳定与paperStats持久保留', async () => {
  const { renderPrintableQuizHtml, appendQuizHistory, readQuizHistory } = await import('../src/core/quiz-engine.js')
  const { dir, cleanup } = await createTempStudyDir('zikao-ep-audit-')
  try {
    // P1-03: score: 0.1 被拒绝，schemaVersion: 2 被拒绝
    assert.throws(
      () =>
        validateExamPaper({
          title: '非法分值',
          courseCode: '00037',
          items: [{ type: 'short', stem: '题1', answer: '答1', score: 0.1 }],
        }),
      /0\.5\.\.50/,
    )
    assert.throws(
      () =>
        validateExamPaper({
          schemaVersion: 2,
          title: '非法版本',
          courseCode: '00037',
          items: [{ type: 'short', stem: '题1', answer: '答1', score: 5 }],
        }),
      /schemaVersion/,
    )

    // P1-04: 仅 A/B 两项却填答案 F 被拦截
    assert.throws(
      () =>
        validateExamPaper({
          title: '答案越界',
          courseCode: '00037',
          items: [{ type: 'single', stem: '题1', options: ['A. 是', 'B. 否'], answer: 'F', score: 2 }],
        }),
      /不在实际选项集合/,
    )

    // P1-03 + P1-06 + P2-01: 支持 judge/multi/essay + keyPoints，保留 updatedAt，且 A4 打印保留原大题顺序
    const saved = await saveExamPaper(dir, {
      paperId: 'ep_audit_1',
      title: '2024真题原序测试',
      courseCode: '00037',
      courseName: '美学',
      year: '2024.04',
      durationMinutes: 150,
      sourceType: 'json_import',
      items: [
        { id: 'q1', section: '一、辨析简答', type: 'essay', score: 10, stem: '先简答', answer: '要点A', keyPoints: ['要点A'] },
        { id: 'q2', section: '二、判断题', type: 'judge', score: 2, stem: '后判断', answer: '正确' },
        { id: 'q3', section: '三、多选题', type: 'multi', score: 3, stem: '再多选', options: ['A. 1', 'B. 2', 'C. 3'], answer: 'AC' },
      ],
    })
    assert.deepEqual(saved.items[0].keyPoints, ['要点A'])
    assert.equal(saved.items[1].type, 'single')
    assert.equal(saved.items[1].answer, 'A')

    const reloaded = await getExamPaper(dir, 'ep_audit_1')
    assert.equal(reloaded.updatedAt, saved.updatedAt)

    const quizPaper = buildQuizPaperFromExamPaper(reloaded)
    const html = renderPrintableQuizHtml({ profileTitle: '测试', paper: quizPaper, mode: 'paper' })
    assert.ok(html.indexOf('先简答') < html.indexOf('后判断'), '原卷第 1 题简答必须排在第 2 题判断之前')
    assert.match(html, /一、辨析简答/)

    // P2-03: 超过 30 条历史后 paperStats 依然保留该真题卷累计次数与最佳正确率
    await appendQuizHistory(dir, { sessionId: 's_ep', source: 'exam_paper', sourcePaperId: 'ep_audit_1', date: '2026-12-01', accuracyPct: 92 })
    for (let i = 0; i < 32; i += 1) {
      await appendQuizHistory(dir, { sessionId: `s_other_${i}`, source: 'local_cards', date: '2026-12-14', accuracyPct: 80 })
    }
    const hist = await readQuizHistory(dir)
    const listed = await listExamPapers(dir, { quizHistory: hist })
    assert.equal(listed.items[0].attemptCount, 1)
    assert.equal(listed.items[0].bestAccuracyPct, 92)
  } finally {
    await cleanup()
  }
})

test('真题与 AI 组卷按全角标点识别非连续选项，不能误用下标', () => {
  const item = { type: 'multiple', stem: '选择两项', options: ['d．甲', 'F）乙', 'C：丙'], answer: 'DF', score: 3, explanation: '甲乙' }
  const paper = { schemaVersion: 1, title: '测试卷', courseCode: '00037', items: [item] }
  assert.equal(validateExamPaper(paper).items[0].answer, 'DF')
  assert.equal(parseAiQuizJson(JSON.stringify(paper))[0].answer, 'DF')
  item.answer = 'AB'
  assert.throws(() => validateExamPaper(paper))
  assert.throws(() => parseAiQuizJson(JSON.stringify(paper)))
})
