import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { computeCardId, createCard, getDueCards, parseCardsMarkdown, submitCardReview } from '../src/core/cards-store.js'
import { initProfile } from '../src/core/profile-store.js'
import { WorkbenchError } from '../src/core/workspace.js'
import { createTempStudyDir } from './helpers/fixture.js'

test('parseCardsMarkdown supports multi-line answers, fullwidth colons and deduplication', () => {
  const md = `# 美学背诵卡

## 绪论·美学学科
Q: 鲍姆嘉通的贡献？
A: ① 1750 年出版《美学》
② 界定为感性学
③ 美学之父

Q：美学研究对象是什么？
A：审美活动

Q:   鲍姆嘉通的贡献？
A: 重复问题应去重
`
  const cards = parseCardsMarkdown(md, '00037', '美学')
  assert.equal(cards.length, 2)
  assert.equal(cards[0].tag, '绪论·美学学科')
  assert.match(cards[0].answer, /② 界定为感性学/)
  assert.equal(cards[1].answer, '审美活动')
})

test('createCard, duplicate guard, review progression and stable cardId on answer edit', async () => {
  const { dir, cleanup } = await createTempStudyDir()
  try {
    const profile = await initProfile(dir, { templateId: 'zhejiang-chinese-202704' })
    const created = await createCard(dir, profile, {
      courseCode: '00037',
      tag: '绪论',
      question: '美学之父是谁？',
      answer: '鲍姆嘉通（1750）',
    })
    assert.equal(created.cardId, computeCardId('00037', '美学之父是谁？'))

    await assert.rejects(
      () => createCard(dir, profile, { courseCode: '00037', tag: '绪论', question: '美学之父是谁？', answer: '重复' }),
      (err) => err instanceof WorkbenchError && err.code === 'DUPLICATE_CARD',
    )

    const due1 = await getDueCards(dir, profile, { todayStr: '2026-12-14' })
    assert.equal(due1.dueCount, 1)

    await submitCardReview(dir, profile, created.cardId, 4, '2026-12-14')
    const due2 = await getDueCards(dir, profile, { todayStr: '2026-12-14' })
    assert.equal(due2.dueCount, 0)

    // 修改答案文本后，cardId 不变，SM-2 进度不丢失
    const cardPath = join(dir, '02-课程笔记/00037-美学/背诵卡.md')
    const raw = await readFile(cardPath, 'utf8')
    await writeFile(cardPath, raw.replace('鲍姆嘉通（1750）', '德国哲学家鲍姆嘉通（1750《美学》）'), 'utf8')

    const allAfterEdit = await getDueCards(dir, profile, { todayStr: '2026-12-14', includeAll: true })
    assert.equal(allAfterEdit.items.length, 1)
    assert.equal(allAfterEdit.items[0].sm2.repetitions, 1)
    assert.equal(allAfterEdit.items[0].sm2.dueDate, '2026-12-15')
  } finally {
    await cleanup()
  }
})
