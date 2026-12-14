import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { createCard, deleteCard, loadAllCards, readSm2State, submitCardReview, updateCard } from '../src/core/cards-store.js'
import { createMistake, deleteMistake, loadMistakes, readMistakesMeta, updateMistake, updateMistakeStatus } from '../src/core/mistakes-store.js'
import { initProfile } from '../src/core/profile-store.js'
import { createTempStudyDir } from './helpers/fixture.js'

test('updateCard 改题干自动迁移 SM-2 进度、防重复 409；deleteCard 无损删卡并清理状态', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-card-ed-')
  try {
    const profile = await initProfile(dir, { templateId: 'zhejiang-chinese-202704' })
    const c1 = await createCard(dir, profile, {
      courseCode: '00037',
      tag: '审美形态',
      question: '优美的本质特征是什么？',
      answer: '和谐静穆。',
    })
    const c2 = await createCard(dir, profile, {
      courseCode: '00037',
      tag: '审美形态',
      question: '崇高的本质特征是什么？',
      answer: '以痛感转化为快感。',
    })

    // 先对 c1 评分建立 SM-2 进度
    await submitCardReview(dir, profile, c1.cardId, 4, '2026-12-14')

    // 1. 仅改答案与标签（含保留控制行）保持 cardId 不变
    const ed1 = await updateCard(dir, profile, {
      courseCode: '00037',
      cardId: c1.cardId,
      tag: '核心考点',
      answer: '第一点\nQ: 伪造题行\n## 伪造标题',
    })
    assert.equal(ed1.migratedFrom, null)
    assert.equal(ed1.card.cardId, c1.cardId)
    assert.equal(ed1.card.tag, '核心考点')
    assert.match(ed1.card.answer, /Q: 伪造题行/)

    // 2. 改题干 -> 生成新 cardId 并自动迁移 SM-2 进度
    const ed2 = await updateCard(dir, profile, {
      courseCode: '00037',
      cardId: c1.cardId,
      question: '优美最核心的美学特征是什么？',
    })
    assert.equal(ed2.migratedFrom, c1.cardId)
    assert.notEqual(ed2.card.cardId, c1.cardId)
    const sm2After = await readSm2State(dir)
    assert.equal(Object.hasOwn(sm2After.cards, c1.cardId), false)
    assert.equal(sm2After.cards[ed2.card.cardId].repetitions, 1)

    // 3. 改题干与 c2 冲突 -> 409 DUPLICATE_CARD
    await assert.rejects(
      () =>
        updateCard(dir, profile, {
          courseCode: '00037',
          cardId: ed2.card.cardId,
          question: c2.question,
        }),
      (err) => err?.code === 'DUPLICATE_CARD' && err?.status === 409,
    )

    // 4. 删除 ed2 -> 剩余 1 张，SM-2 状态同步清理
    const del = await deleteCard(dir, profile, { courseCode: '00037', cardId: ed2.card.cardId })
    assert.equal(del.remainingCount, 1)
    const all = await loadAllCards(dir, profile, '2026-12-14')
    assert.equal(all.cards.length, 1)
    assert.equal(all.cards[0].cardId, c2.cardId)
    const sm2Final = await readSm2State(dir)
    assert.equal(Object.hasOwn(sm2Final.cards, ed2.card.cardId), false)
  } finally {
    await cleanup()
  }
})

test('updateMistake 与 deleteMistake 逐字节保留非表格内容，并自动迁移/重映射元数据', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-mistake-ed-')
  try {
    const profile = await initProfile(dir, { templateId: 'zhejiang-chinese-202704' })
    const m1 = await createMistake(dir, profile, {
      date: '2026-12-14',
      course: '00037 美学',
      questionType: '单选',
      topic: '审美形态',
      myAnswer: '选了B',
      standardAnswer: '选A',
      reason: '概念混淆',
    })
    const m2 = await createMistake(dir, profile, {
      date: '2026-12-14',
      course: '00037 美学',
      questionType: '单选',
      topic: '审美形态',
      myAnswer: '选了C',
      standardAnswer: '选D',
      reason: '漏看否定词',
    })
    assert.equal(m2.mistakeId, `${m1.mistakeId}_1`)

    // 手动在错题本末尾追加一段非表格待办，验证编辑与删除绝不破坏它
    const mistakesPath = join(dir, profile.paths.mistakesFile)
    const rawBefore = await readFile(mistakesPath, 'utf8')
    const footerNote = '\n## 本周复盘待办\n- [ ] 整理审美形态对比表\n'
    await writeFile(mistakesPath, `${rawBefore}${footerNote}`, 'utf8')

    // 标记 m2 为 reviewing
    await updateMistakeStatus(dir, profile, m2.mistakeId, 'reviewing', true)

    // 1. 编辑 m1 的考点 -> m1 获得新 ID，且 m2 的 ID 从 _1 前移为原 baseId，meta 均正确跟随
    const upd = await updateMistake(dir, profile, m1.mistakeId, {
      topic: '优美与崇高区分',
      reason: '漏看关键限定词',
    })
    assert.equal(upd.migratedFrom, m1.mistakeId)

    const loaded1 = await loadMistakes(dir, profile)
    assert.equal(loaded1.allItems.length, 2)
    const movedM2 = loaded1.allItems.find((x) => x.topic === '审美形态')
    assert.equal(movedM2.status, 'reviewing')
    assert.equal(movedM2.reviewCount, 2)

    // 确认末尾非表格段落完好无损
    const rawAfterEdit = await readFile(mistakesPath, 'utf8')
    assert.ok(rawAfterEdit.includes('## 本周复盘待办\n- [ ] 整理审美形态对比表'))

    // 2. 删除 m1（编辑后的），验证剩余 1 条且元数据干净
    const del = await deleteMistake(dir, profile, upd.mistake.mistakeId)
    assert.equal(del.remainingCount, 1)
    const rawAfterDel = await readFile(mistakesPath, 'utf8')
    assert.ok(rawAfterDel.includes('## 本周复盘待办\n- [ ] 整理审美形态对比表'))
    const meta = await readMistakesMeta(dir)
    assert.equal(Object.hasOwn(meta.items, upd.mistake.mistakeId), false)
    assert.equal(meta.items[movedM2.mistakeId].status, 'reviewing')
  } finally {
    await cleanup()
  }
})

test('v1.5.0 审计回归: P0-01 卡片编辑保留手写注释与CRLF并拦截重复题干；P0-03/P1-08 错题保留CRLF、correctApproach别名与过期指纹409', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-v15-safety-')
  try {
    const profile = await initProfile(dir, { templateId: 'zhejiang-chinese-202704' })
    const cardsPath = join(dir, profile.courses[0].cardsFile)
    await mkdir(dirname(cardsPath), { recursive: true })
    const crlfCards = '# 00037 美学 · 背诵卡\r\n\r\n## 审美形态\r\n> 手写学习批注：千万不能丢\r\nQ: 优美特征\r\nA: 和谐静穆\r\n\r\nQ: 崇高特征\r\nA: 痛感转快感\r\n'
    await writeFile(cardsPath, crlfCards, 'utf8')

    const allBefore = await loadAllCards(dir, profile, '2026-12-14')
    const targetCard = allBefore.cards.find((c) => c.question === '优美特征')
    await updateCard(dir, profile, { courseCode: '00037', cardId: targetCard.cardId, answer: '和谐静穆、形式典雅' })

    const rawCardsAfter = await readFile(cardsPath, 'utf8')
    assert.ok(rawCardsAfter.includes('> 手写学习批注：千万不能丢\r\n'), '必须保留手写注释与 CRLF')
    assert.ok(rawCardsAfter.includes('Q: 崇高特征\r\nA: 痛感转快感\r\n'), '未编辑卡片必须逐字节保留')

    // 重复题干拒绝自动编辑（P0-01）
    await writeFile(cardsPath, `${rawCardsAfter}\r\nQ: 优美特征\r\nA: 另一份答案\r\n`, 'utf8')
    await assert.rejects(
      () => updateCard(dir, profile, { courseCode: '00037', cardId: targetCard.cardId, answer: '尝试修改' }),
      (err) => err?.code === 'AMBIGUOUS_CARD' && err?.status === 409,
    )

    // 错题 CRLF 保留 + correctApproach 别名 + 过期指纹 409（P0-03 + P1-08）
    const mistakesPath = join(dir, profile.paths.mistakesFile)
    await mkdir(dirname(mistakesPath), { recursive: true })
    const crlfMistakes = '# 错题本\r\n\r\n| 日期 | 课程 | 题型 | 题目 / 考点 | 我的答案（错在哪） | 正确答案 / 采分点 | 失分原因 | 复习次数 |\r\n|---|---|---|---|---|---|---|---|\r\n| 2026-12-14 | 00037 美学 | 单选 | 同考点 | 错1 | 正1 | 原因1 | 1 |\r\n| 2026-12-14 | 00037 美学 | 单选 | 同考点 | 错2 | 正2 | 原因2 | 1 |\r\n\r\n## CRLF待办\r\n- [ ] 保留CRLF\r\n'
    await writeFile(mistakesPath, crlfMistakes, 'utf8')
    const mList = await loadMistakes(dir, profile)
    const first = mList.allItems.find((x) => x.myAnswer === '错1')
    const second = mList.allItems.find((x) => x.myAnswer === '错2')

    // 用 correctApproach 别名更新 first
    await updateMistake(dir, profile, first.mistakeId, {
      expectedFingerprint: first.fingerprint,
      correctApproach: '更新后的标准思路',
    })
    const rawMAfter = await readFile(mistakesPath, 'utf8')
    assert.ok(rawMAfter.includes('## CRLF待办\r\n- [ ] 保留CRLF\r\n'), '错题本非表格段落与 CRLF 必须逐字节保留')

    // 使用过期指纹删除 second 必须报 409 MISTAKE_CONFLICT
    await assert.rejects(
      () => deleteMistake(dir, profile, second.mistakeId, { expectedFingerprint: 'stale_fp_123' }),
      (err) => err?.code === 'MISTAKE_CONFLICT' && err?.status === 409,
    )
  } finally {
    await cleanup()
  }
})
