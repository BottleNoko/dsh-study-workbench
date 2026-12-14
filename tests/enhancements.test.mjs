import assert from 'node:assert/strict'
import test from 'node:test'
import { API_BASE, registerWorkbenchRoutes } from '../src/api/routes.js'
import { batchCreateCards, submitCardReview } from '../src/core/cards-store.js'
import { reviewCardFsrs } from '../src/core/fsrs.js'
import { createMistake, renderPrintableMistakesHtml } from '../src/core/mistakes-store.js'
import { initProfile, updateReviewEngine } from '../src/core/profile-store.js'
import { createTempStudyDir } from './helpers/fixture.js'

test('FSRS engine computes DSR stability/difficulty progression and lapse reset', () => {
  const s1 = reviewCardFsrs(null, 4, '2026-12-14')
  assert.equal(s1.engine, 'fsrs')
  assert.equal(s1.repetitions, 1)
  assert.equal(s1.intervalDays, 3)
  assert.equal(s1.dueDate, '2026-12-17')

  const s2 = reviewCardFsrs(s1, 5, '2026-12-17')
  assert.equal(s2.repetitions, 2)
  assert.ok(s2.stability > s1.stability)
  assert.ok(s2.intervalDays > s1.intervalDays)

  const afterFail = reviewCardFsrs(s2, 1, '2026-12-25')
  assert.equal(afterFail.repetitions, 0)
  assert.equal(afterFail.intervalDays, 1)
  assert.equal(afterFail.lapses, 1)
  assert.ok(afterFail.stability < s2.stability)
})

test('batchCreateCards imports multiple Q/A cards, deduplicates and supports FSRS review switch', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-enh-')
  try {
    let profile = await initProfile(dir, { templateId: 'zhejiang-chinese-202704' })
    const rawText = `## 第二章·审美活动
Q: 审美惊异的哲学提出者是谁？
A: 黑格尔（“起于惊异”）。

Q: 澄明之境属于什么哲学范畴？
A: 本体论（存在论）范畴。

Q: 审美惊异的哲学提出者是谁？
A: 重复问题应被跳过
`
    const batch = await batchCreateCards(dir, profile, { courseCode: '00037', defaultTag: '默认', rawText })
    assert.equal(batch.addedCount, 2)
    assert.equal(batch.skippedCount, 0)

    // 再次导入同一文本，全部跳过
    const batch2 = await batchCreateCards(dir, profile, { courseCode: '00037', defaultTag: '默认', rawText })
    assert.equal(batch2.addedCount, 0)
    assert.equal(batch2.skippedCount, 2)

    // 切换到 FSRS 引擎评分
    profile = await updateReviewEngine(dir, 'fsrs')
    assert.equal(profile.reviewEngine, 'fsrs')
    const rev = await submitCardReview(dir, profile, batch.cards[0].cardId, 4, '2026-12-14')
    assert.equal(rev.engine, 'fsrs')
    assert.equal(rev.sm2.engine, 'fsrs')
    assert.ok(rev.sm2.stability > 0)
  } finally {
    await cleanup()
  }
})

test('Mistakes printable export and variant_question / split_to_cards prompts work end-to-end', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-export-')
  const routes = new Map()
  const dispose = registerWorkbenchRoutes(
    {
      connection: {
        fetch: {
          register({ path, methods, fetch }) {
            for (const m of methods) routes.set(`${m} ${path}`, fetch)
            return () => {}
          },
        },
      },
    },
    () => dir,
  )

  try {
    const profile = await initProfile(dir, { templateId: 'zhejiang-chinese-202704' })
    const m = await createMistake(dir, profile, {
      date: '2026-12-14',
      course: '00037 美学',
      questionType: '单选',
      topic: '美学之父',
      originalQuestion: '被称为“美学之父”的是（ ）\nA. 康德\nB. 鲍姆嘉通',
      myAnswer: 'A',
      standardAnswer: 'B 鲍姆嘉通（1750《美学》）',
      reason: '人物混淆',
    })

    // Practice mode hides standard answer, review mode includes it
    const practiceHtml = renderPrintableMistakesHtml({ profileTitle: profile.title, items: [m], mode: 'practice' })
    assert.match(practiceHtml, /重做练习卷/)
    assert.ok(!practiceHtml.includes('鲍姆嘉通（1750《美学》）'))

    const reviewRes = await routes.get(`GET ${API_BASE}/mistakes/export`)(
      new Request(`http://localhost${API_BASE}/mistakes/export?mode=review`),
    )
    assert.equal(reviewRes.status, 200)
    const reviewHtml = await reviewRes.text()
    assert.match(reviewHtml, /鲍姆嘉通（1750《美学》）/)

    // Variant question prompt
    const varRes = await routes.get(`POST ${API_BASE}/prompts/build`)(
      new Request(`http://localhost${API_BASE}/prompts/build`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'variant_question', mistakeId: m.mistakeId }),
      }),
    )
    const varJson = await varRes.json()
    assert.equal(varJson.ok, true)
    assert.match(varJson.data.prompt, /2 道同类变式题/)
    assert.match(varJson.data.prompt, /美学之父/)

    // Split to cards prompt
    const splitRes = await routes.get(`POST ${API_BASE}/prompts/build`)(
      new Request(`http://localhost${API_BASE}/prompts/build`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'split_to_cards', courseCode: '00037', sourceText: '1750年鲍姆嘉通出版《美学》。' }),
      }),
    )
    const splitJson = await splitRes.json()
    assert.equal(splitJson.ok, true)
    assert.match(splitJson.data.prompt, /一卡只问 1 个具体知识点/)
  } finally {
    dispose()
    await cleanup()
  }
})
