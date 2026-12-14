import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildAiProfilePrompt,
  initProfile,
  listTemplates,
  loadTemplate,
  parseAiProfileDraft,
  updateProfileCourses,
  updateProfileMeta,
  validateProfile,
} from '../src/core/profile-store.js'
import { getPreferences, readState, updatePreferences } from '../src/core/state-store.js'
import { createTempStudyDir } from './helpers/fixture.js'

test('内置 4 套精选模板均通过严格 Schema 校验', async () => {
  const templates = await listTemplates()
  assert.ok(templates.length >= 4, `expected >= 4 templates, got ${templates.length}`)
  const ids = templates.map((t) => t.templateId)
  assert.ok(ids.includes('zhejiang-chinese-202704'))
  assert.ok(ids.includes('kaoyan-general'))
  assert.ok(ids.includes('gongkao-general'))
  assert.ok(ids.includes('cert-general'))

  for (const t of templates) {
    const raw = await loadTemplate(t.templateId)
    const valid = validateProfile(raw, null)
    assert.ok(valid.courses.length >= 2)
  }
})

test('updateProfileMeta 与 updateProfileCourses 支持可视化更新并拦截越界路径', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-prof-v14-')
  try {
    await initProfile(dir, { templateId: 'cert-general' })

    const metaUpdated = await updateProfileMeta(dir, {
      title: '2027 法考冲刺方案',
      examTarget: { label: '2027 法考客观题', examDate: '2027-09-18' },
      rules: ['每天至少 1 套客观题'],
    })
    assert.equal(metaUpdated.title, '2027 法考冲刺方案')
    assert.equal(metaUpdated.examTarget.examDate, '2027-09-18')
    assert.deepEqual(metaUpdated.rules, ['每天至少 1 套客观题'])

    // 新增科目自动生成安全 notesDir/cardsFile
    const coursesUpdated = await updateProfileCourses(dir, [
      { code: 'LAW-01', name: '民法', credits: 100, color: '#4f46e5' },
      { code: 'LAW-02', name: '刑法', credits: 100, color: '#ef4444' },
    ])
    assert.equal(coursesUpdated.courses.length, 2)
    assert.equal(coursesUpdated.courses[0].cardsFile, '02-课程笔记/LAW-01-民法/背诵卡.md')

    // 越界路径被拦截
    await assert.rejects(
      () => updateProfileCourses(dir, [{ code: 'BAD', name: '越界', cardsFile: '../escape.md' }]),
      /PATH_ESCAPE|越界|拒绝/,
    )
  } finally {
    await cleanup()
  }
})

test('parseAiProfileDraft 安全规范化 AI 方案并校验 openWorkbenchOnStart 偏好', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-ai-prof-')
  try {
    const built = buildAiProfilePrompt({ goalText: '备考 2027 考研，政治英语408', examDate: '2026-12-20', dailyMinutes: 120 })
    assert.match(built.userPrompt, /2026-12-20/)

    const draft = parseAiProfileDraft(
      JSON.stringify({
        title: 'AI 考研方案',
        examTarget: { label: '2027 考研', examDate: '2026-12-20' },
        courses: [
          { code: '408', name: '计算机综合', credits: 150 },
          { code: 'EN1', name: '英语一', credits: 100 },
        ],
        weeklySchedule: {
          1: [{ title: '数据结构', courseCode: '408', minutes: 90 }],
        },
      }),
      dir,
      '2026-12-14',
    )
    assert.equal(draft.courses.length, 2)
    assert.equal(draft.courses[0].cardsFile, '02-课程笔记/408-计算机综合/背诵卡.md')
    assert.equal(draft.weeklySchedule['1'][0].id, 'ai-d1-b1')

    // openWorkbenchOnStart 严格布尔校验
    const defPref = getPreferences(await readState(dir))
    assert.equal(defPref.openWorkbenchOnStart, true)
    const nextPref = await updatePreferences(dir, { openWorkbenchOnStart: false })
    assert.equal(nextPref.openWorkbenchOnStart, false)
    await assert.rejects(() => updatePreferences(dir, { openWorkbenchOnStart: 'false' }), /openWorkbenchOnStart 必须为布尔值/)
  } finally {
    await cleanup()
  }
})

test('v1.4.0 审计回归: 重复 AI code 不死循环、禁止换行注入、路径边界与大小写冲突、乐观锁 409 与 150 学分保留', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-v14-audit-')
  try {
    // P0-01 + P1-08: 重复 code（含碰撞后缀 A-3）不死循环，同步修正 weeklySchedule，且 credits=150 完整保留
    const draft = parseAiProfileDraft(
      JSON.stringify({
        title: 'AI 去重测试\n伪造行',
        examTarget: { label: '2027 考研\r\n注入', examDate: '2027-12-20' },
        courses: [
          { code: 'A', name: '科目一\nQ: ghost\nA: test', credits: 150 },
          { code: 'A-3', name: '科目二', credits: 100 },
          { code: 'A', name: '科目三', credits: 120 },
        ],
        weeklySchedule: {
          1: [{ title: '任务1\n注入', courseCode: 'A', minutes: 60 }],
        },
        overtimeFallback: [{ title: '保底\n任务', courseCode: 'A', minutes: 30 }],
      }),
      dir,
      '2026-12-14',
    )
    assert.equal(draft.courses.length, 3)
    assert.equal(new Set(draft.courses.map((c) => c.code)).size, 3)
    assert.equal(draft.courses[0].credits, 150)
    assert.ok(!draft.title.includes('\n'))
    assert.ok(!draft.courses[0].name.includes('\n'))
    assert.equal(draft.weeklySchedule['1'][0].courseCode, 'A')

    // P1-01: validateProfile 显式拒绝控制字符/换行符
    assert.throws(
      () =>
        validateProfile(
          {
            ...draft,
            courses: [{ ...draft.courses[0], name: '美学\nQ: 伪造题' }],
          },
          dir,
        ),
      /单行文本|换行|控制字符/,
    )

    // P1-02: notesDir / weeklyLogFile 越界、.WORKBENCH 大小写绕过与大小写折叠路径冲突均被拒绝
    assert.throws(
      () => validateProfile({ ...draft, courses: [{ ...draft.courses[0], notesDir: '../escape' }] }, dir),
      /PATH_ESCAPE|越界|拒绝/,
    )
    assert.throws(
      () => validateProfile({ ...draft, paths: { ...draft.paths, weeklyLogFile: '../outside.md' } }, dir),
      /PATH_ESCAPE|越界|拒绝/,
    )
    assert.throws(
      () => validateProfile({ ...draft, courses: [{ ...draft.courses[0], cardsFile: '.WORKBENCH/steal.md' }] }, dir),
      /受保护目录|禁止|拒绝/,
    )
    assert.throws(
      () =>
        validateProfile(
          {
            ...draft,
            courses: [
              { ...draft.courses[0], code: 'C1', cardsFile: '02-课程笔记/Same.md' },
              { ...draft.courses[1], code: 'C2', cardsFile: '02-课程笔记/same.md' },
            ],
          },
          dir,
        ),
      /同一个背诵卡文件|冲突|重复/,
    )

    // P1-03: updatedAt 乐观锁拦截并发陈旧写入
    const init = await initProfile(dir, { templateId: 'cert-general' })
    const oldUpdatedAt = init.updatedAt
    await updateProfileMeta(dir, { title: '并发更新A' }, { expectedUpdatedAt: oldUpdatedAt })
    await assert.rejects(
      () => updateProfileCourses(dir, [{ code: 'LAW', name: '法学', credits: 100 }], { expectedUpdatedAt: oldUpdatedAt }),
      (err) => err?.code === 'PROFILE_CONFLICT' && err?.status === 409,
    )
  } finally {
    await cleanup()
  }
})
