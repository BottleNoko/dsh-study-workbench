import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { getDueCards } from '../src/core/cards-store.js'
import { convertMistakeToCard, createMistake, loadMistakes, parseMistakesMarkdown, updateMistakeStatus } from '../src/core/mistakes-store.js'
import { initProfile } from '../src/core/profile-store.js'
import { createTempStudyDir } from './helpers/fixture.js'

test('parseMistakesMarkdown preserves non-table blocks and parses mixed rows safely', async () => {
  const { dir, cleanup } = await createTempStudyDir()
  try {
    const profile = await initProfile(dir, { templateId: 'zhejiang-chinese-202704' })
    const mistakesDir = join(dir, '03-真题与错题')
    await mkdir(mistakesDir, { recursive: true })
    const original = `# 错题本

| 日期 | 课程 | 题型 | 题目 / 考点 | 我的答案（错在哪） | 正确答案 / 采分点 | 失分原因 | 复习次数 |
|---|---|---|---|---|---|---|---|
| 2026-10-25 | 00037 美学 | 单选 Q7 | 维特根斯坦“审美反应” | 选 D | B 维特根斯坦 | 人物记混 | **2** |

## 待做成背诵卡的题

- [ ] 四个人物配对卡
- [ ] 美学研究对象四说
| 2026-11-11 | 00538 文学史 | 简答 | 楚辞与赋的区别 | 只答体式 | 体式 + 性质 | 漏层 | 1 |
`
    const filePath = join(mistakesDir, '错题本.md')
    await writeFile(filePath, original, 'utf8')

    const parsed = parseMistakesMarkdown(original)
    assert.equal(parsed.length, 2)
    assert.equal(parsed[0].reviewCount, 2)

    // 追加带管道符、换行和完整原始题目的新错题，不得破坏原非表格段落
    const added = await createMistake(dir, profile, {
      date: '2026-12-14',
      course: '00541 语言学概论',
      questionType: '简答',
      topic: '语言 | 言语的区别',
      originalQuestion: '简述语言和言语的主要区别及二者的关系。\n（提示：从社会/个人层面作答）',
      myAnswer: '缺个人层面',
      standardAnswer: '①语言是社会的\n②言语是个人的',
      reason: '漏采分点',
    })

    const afterRaw = await readFile(filePath, 'utf8')
    assert.ok(afterRaw.includes('## 待做成背诵卡的题'))
    assert.ok(afterRaw.includes('- [ ] 四个人物配对卡'))

    const loaded = await loadMistakes(dir, profile)
    assert.equal(loaded.allItems.length, 3)
    const newest = loaded.allItems.find((m) => m.mistakeId === added.mistakeId)
    assert.equal(newest.topic, '语言 | 言语的区别')
    assert.match(newest.originalQuestion, /简述语言和言语的主要区别/)
    assert.match(newest.standardAnswer, /①语言是社会的\n②言语是个人的/)

    // 状态流转与一键转背诵卡
    await updateMistakeStatus(dir, profile, added.mistakeId, 'mastered', true)
    const afterStatus = await loadMistakes(dir, profile, { status: 'mastered' })
    assert.equal(afterStatus.items.length, 1)
    assert.equal(afterStatus.items[0].reviewCount, 2)

    const converted = await convertMistakeToCard(dir, profile, {
      mistakeId: added.mistakeId,
      courseCode: '00541',
      tag: '错题转化',
    })
    assert.ok(converted.card.cardId)

    const dueCards = await getDueCards(dir, profile, { course: '00541' })
    assert.equal(dueCards.dueCount, 1)
  } finally {
    await cleanup()
  }
})
