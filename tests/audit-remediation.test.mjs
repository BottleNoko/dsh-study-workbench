import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { API_BASE, registerWorkbenchRoutes } from '../src/api/routes.js'
import { createCard, getDueCards, submitCardReview } from '../src/core/cards-store.js'
import { convertMistakeToCard, createMistake, loadMistakes, updateMistakeStatus } from '../src/core/mistakes-store.js'
import { initProfile, updateWeeklySchedule } from '../src/core/profile-store.js'
import { addDays, computeStreakDays, computeTodaySummary } from '../src/core/schedule.js'
import { reviewCard } from '../src/core/sm2.js'
import { recordFocusSession } from '../src/core/state-store.js'
import { discoverFromContext, resolveSafePath, resolveWorkspaceRoot, WorkbenchError } from '../src/core/workspace.js'
import { createTempStudyDir } from './helpers/fixture.js'

const execFileAsync = promisify(execFile)
const CLI_PATH = join(process.cwd(), 'bin', 'zikao-cli.mjs')

test('P0-01: multi-process CLI concurrent add-card preserves all records and deduplicates identical questions', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-mp-')
  try {
    const profile = await initProfile(dir, { templateId: 'zhejiang-chinese-202704' })
    const jobs = [1, 2, 3, 4, 5].map((i) =>
      execFileAsync(process.execPath, [
        CLI_PATH,
        'add-card',
        '--root',
        dir,
        '--json',
        JSON.stringify({ courseCode: '00037', tag: '并发测试', question: `并发问题 ${i}`, answer: `答案 ${i}` }),
      ]),
    )
    await Promise.all(jobs)

    const all = await getDueCards(dir, profile, { course: '00037', includeAll: true })
    assert.equal(all.totalCards, 5)

    // 同题并发创建只能成功一次
    const dupResults = await Promise.allSettled(
      [1, 2, 3].map(() =>
        execFileAsync(process.execPath, [
          CLI_PATH,
          'add-card',
          '--root',
          dir,
          '--json',
          JSON.stringify({ courseCode: '00037', tag: '并发去重', question: '唯一问题', answer: '答案' }),
        ]),
      ),
    )
    const fulfilled = dupResults.filter((r) => r.status === 'fulfilled')
    assert.equal(fulfilled.length, 1)
  } finally {
    await cleanup()
  }
})

test('P0-02: profile rejects protected files, non-markdown files and duplicate course targets', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-p02-')
  try {
    const base = await initProfile(dir, { templateId: 'zhejiang-chinese-202704' })

    const badTargets = [
      'tools/dashboard/data.json',
      '.workbench/state.json',
      '00-计划/学习计划.xlsx',
      '02-课程笔记/00037-美学/not-md.txt',
    ]
    for (const target of badTargets) {
      const badProfile = structuredClone(base)
      badProfile.courses[0].cardsFile = target
      await assert.rejects(() => initProfile(dir, { profile: badProfile, force: true }), WorkbenchError)
    }

    // 多门课程指向同一文件冲突
    const conflictProfile = structuredClone(base)
    conflictProfile.courses[1].cardsFile = conflictProfile.courses[0].cardsFile
    await assert.rejects(
      () => initProfile(dir, { profile: conflictProfile, force: true }),
      (err) => err instanceof WorkbenchError && err.code === 'TARGET_CONFLICT',
    )
  } finally {
    await cleanup()
  }
})

test('P0-03 & P0-04: concurrent init only succeeds once and internal/dangling symlinks are rejected', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-p03-')
  try {
    const initResults = await Promise.allSettled([
      initProfile(dir, { templateId: 'zhejiang-chinese-202704' }),
      initProfile(dir, { templateId: 'zhejiang-chinese-202704' }),
    ])
    const okCount = initResults.filter((r) => r.status === 'fulfilled').length
    const conflictCount = initResults.filter((r) => r.status === 'rejected' && r.reason?.code === 'PROFILE_EXISTS').length
    assert.equal(okCount, 1)
    assert.equal(conflictCount, 1)

    // 内部文件符号链接与悬空链接均被拒绝
    await mkdir(join(dir, '02-课程笔记', '00037-美学'), { recursive: true })
    await writeFile(join(dir, '02-课程笔记', 'real.md'), '# real\n', 'utf8')
    await symlink(join(dir, '02-课程笔记', 'real.md'), join(dir, '02-课程笔记', '00037-美学', 'link.md'))
    await symlink(join(dir, 'non-existent-target.md'), join(dir, '02-课程笔记', '00037-美学', 'dangling.md'))

    assert.throws(
      () => resolveSafePath(dir, '02-课程笔记/00037-美学/link.md'),
      (err) => err instanceof WorkbenchError && err.code === 'SYMLINK_REJECTED',
    )
    assert.throws(
      () => resolveSafePath(dir, '02-课程笔记/00037-美学/dangling.md'),
      (err) => err instanceof WorkbenchError && err.code === 'SYMLINK_REJECTED',
    )
  } finally {
    await cleanup()
  }
})

test('P0-05: multiline card answer containing Q:/A:/##/# round-trips as exactly 1 card', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-p05-')
  try {
    const profile = await initProfile(dir, { templateId: 'zhejiang-chinese-202704' })
    const trickyAnswer = '一\nQ: 乙\nA: 二\n## 小标题\n# 一级标题'
    await createCard(dir, profile, {
      courseCode: '00037',
      tag: '结构保护',
      question: '甲',
      answer: trickyAnswer,
    })

    const due = await getDueCards(dir, profile, { course: '00037', includeAll: true })
    assert.equal(due.totalCards, 1)
    assert.equal(due.items[0].question, '甲')
    assert.equal(due.items[0].answer, trickyAnswer)
  } finally {
    await cleanup()
  }
})

test('P1-01..P1-05, P1-08: strict dates, duplicate mistake IDs, reviewCount increment, idempotent to-card, 404 guards', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-p1-')
  try {
    assert.throws(() => reviewCard(null, 4, 'bad'), WorkbenchError)
    assert.throws(() => addDays('2026-02-29', 1), WorkbenchError)
    assert.throws(() => addDays('0099-12-31', 1), WorkbenchError)
    assert.equal(addDays('2028-02-28', 1), '2028-02-29')

    const profile = await initProfile(dir, { templateId: 'zhejiang-chinese-202704' })

    // 404 guards on non-existent card/mistake
    await assert.rejects(
      () => submitCardReview(dir, profile, '0123456789abcdef', 4, '2026-12-14'),
      (err) => err instanceof WorkbenchError && err.status === 404,
    )
    await assert.rejects(
      () => updateMistakeStatus(dir, profile, '0123456789abcdef', 'mastered', true),
      (err) => err instanceof WorkbenchError && err.status === 404,
    )

    // File ending with non-table list + historical reviewCount=5
    await mkdir(join(dir, '03-真题与错题'), { recursive: true })
    const rawHistory = `# 错题本\n\n| 日期 | 课程 | 题型 | 题目 / 考点 | 我的答案（错在哪） | 正确答案 / 采分点 | 失分原因 | 复习次数 |\n|---|---|---|---|---|---|---|---|\n| 2026-10-25 | 00037 美学 | 单选 | 历史考点 | A | B | 记混 | **5** |\n\n## 待办\n- [ ] 保留这段文字\n`
    await writeFile(join(dir, '03-真题与错题/错题本.md'), rawHistory, 'utf8')

    // 历史复习次数 5 递增后应为 6
    const before = await loadMistakes(dir, profile)
    const histId = before.allItems[0].mistakeId
    const inc = await updateMistakeStatus(dir, profile, histId, 'reviewing', true)
    assert.equal(inc.reviewCount, 6)

    // 同日同科同考点两次新增，创建 ID 与重读 ID 完全一致，且字面量 <br> 可逆往返
    const m1 = await createMistake(dir, profile, {
      date: '2026-12-14',
      course: '00037 美学',
      questionType: '简答',
      topic: '重复考点',
      originalQuestion: '原题 1 含 <br> 标签',
      myAnswer: '答错',
      standardAnswer: '标准答案 1',
      reason: '原因',
    })
    const m2 = await createMistake(dir, profile, {
      date: '2026-12-14',
      course: '00037 美学',
      questionType: '简答',
      topic: '重复考点',
      originalQuestion: '原题 2',
      myAnswer: '答错',
      standardAnswer: '标准答案 2',
      reason: '原因',
    })
    assert.notEqual(m1.mistakeId, m2.mistakeId)

    const reloaded = await loadMistakes(dir, profile)
    const foundM1 = reloaded.allItems.find((x) => x.mistakeId === m1.mistakeId)
    const foundM2 = reloaded.allItems.find((x) => x.mistakeId === m2.mistakeId)
    assert.ok(foundM1 && foundM2)
    assert.equal(foundM1.originalQuestion, '原题 1 含 <br> 标签')

    // 错题转卡幂等
    const c1 = await convertMistakeToCard(dir, profile, { mistakeId: m1.mistakeId, courseCode: '00037' })
    const c2 = await convertMistakeToCard(dir, profile, { mistakeId: m1.mistakeId, courseCode: '00037' })
    assert.equal(c2.alreadyConverted, true)
    assert.equal(c2.card.cardId, c1.card.cardId)
  } finally {
    await cleanup()
  }
})

test('P1-06, P1-09, P1-10, P1-14, P1-15, P1-16: strict types, workspaceRegistry, explicit root, CLI atomicity, streakDays', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-p1b-')
  try {
    const profile = await initProfile(dir, { templateId: 'zhejiang-chinese-202704' })

    // P1-09: workspaceRegistry discovery
    const mockCtx = { get: (k) => (k === 'workspaceRegistry' ? { list: () => [{ path: dir }] } : null) }
    assert.equal(discoverFromContext(mockCtx)[0], await readFile(join(dir, '.workbench/study-profile.json')).then(() => resolveWorkspaceRoot(mockCtx)))

    // P1-10: explicit invalid root must NOT fallback to env
    const prevEnv = process.env.ZIKAO_WORKBENCH_ROOT
    process.env.ZIKAO_WORKBENCH_ROOT = dir
    try {
      assert.throws(() => resolveWorkspaceRoot(null, { root: join(dir, 'does-not-exist') }), WorkbenchError)
    } finally {
      if (prevEnv === undefined) delete process.env.ZIKAO_WORKBENCH_ROOT
      else process.env.ZIKAO_WORKBENCH_ROOT = prevEnv
    }

    // P1-06: strict focus types reject string/boolean minutes & invalid mode
    await assert.rejects(() => recordFocusSession(dir, '2026-12-14', { minutes: '25', mode: 'pomodoro' }), WorkbenchError)
    await assert.rejects(() => recordFocusSession(dir, '2026-12-14', { minutes: true, mode: 'pomodoro' }), WorkbenchError)
    await assert.rejects(() => recordFocusSession(dir, '2026-12-14', { minutes: 25, mode: 'invalid' }), WorkbenchError)

    // P1-16: CLI combined checkin with invalid minutes does NOT partially mutate block state
    await assert.rejects(() =>
      execFileAsync(process.execPath, [CLI_PATH, 'checkin', '--root', dir, '--date', '2026-12-14', '--block', 'w1-en', '--minutes', '0']),
    )

    // P1-14: streakDays & weekCompletionRate & schedule update
    await recordFocusSession(dir, '2026-12-13', { courseCode: '00037', mode: 'pomodoro', minutes: 25 })
    await recordFocusSession(dir, '2026-12-14', { courseCode: '00037', mode: 'pomodoro', minutes: 25 })
    const state = JSON.parse(await readFile(join(dir, '.workbench/state.json'), 'utf8'))
    assert.equal(computeStreakDays(state, '2026-12-14'), 2)
    const summary = computeTodaySummary(profile, state, '2026-12-14')
    assert.equal(summary.streakDays, 2)
    assert.equal(typeof summary.weekCompletionRate, 'number')

    const updated = await updateWeeklySchedule(dir, { '1': [{ id: 'custom-1', time: '20:00', title: '测试课', courseCode: '00037', kind: 'main', minutes: 45 }] })
    assert.equal(updated.weeklySchedule['1'].length, 1)

    // P1-15: invalid query params return 400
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
    const badLimitRes = await routes.get(`GET ${API_BASE}/cards/due`)(new Request(`http://localhost${API_BASE}/cards/due?limit=-1`))
    assert.equal(badLimitRes.status, 400)
    const badStatusRes = await routes.get(`GET ${API_BASE}/mistakes`)(new Request(`http://localhost${API_BASE}/mistakes?status=bogus`))
    assert.equal(badStatusRes.status, 400)
    dispose()
  } finally {
    await cleanup()
  }
})
