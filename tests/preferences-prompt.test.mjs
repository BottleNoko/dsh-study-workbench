import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { buildAssistantPrompt, getQuizStyleInstruction, getTutorStyleInstruction, resolveTutorStyle } from '../src/core/prompt-builder.js'
import { getPreferences, readState, updatePreferences } from '../src/core/state-store.js'
import { createTempStudyDir } from './helpers/fixture.js'

test('偏好设置默认值、原子读写与严格枚举校验', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-pref-')
  try {
    const defaultTts = { mode: 'browser', baseUrl: 'http://127.0.0.1:8880/v1', model: 'kokoro', voice: 'zf_xiaoxiao', apiKey: '', hasApiKey: false }
    const initial = getPreferences(await readState(dir))
    assert.deepEqual(initial, { tutorStyle: 'direct', quizWrongImportMode: 'confirm', openWorkbenchOnStart: true, ttsConfig: defaultTts })

    const updated = await updatePreferences(dir, { tutorStyle: 'socratic' })
    assert.deepEqual(updated, { tutorStyle: 'socratic', quizWrongImportMode: 'confirm', openWorkbenchOnStart: true, ttsConfig: defaultTts })

    const updated2 = await updatePreferences(dir, { quizWrongImportMode: 'auto' })
    assert.deepEqual(updated2, { tutorStyle: 'socratic', quizWrongImportMode: 'auto', openWorkbenchOnStart: true, ttsConfig: defaultTts })

    const persisted = getPreferences(await readState(dir))
    assert.deepEqual(persisted, { tutorStyle: 'socratic', quizWrongImportMode: 'auto', openWorkbenchOnStart: true, ttsConfig: defaultTts })

    await assert.rejects(() => updatePreferences(dir, { tutorStyle: 'invalid' }), /tutorStyle/)
    await assert.rejects(() => updatePreferences(dir, { quizWrongImportMode: 'manual' }), /quizWrongImportMode/)
    await assert.rejects(() => updatePreferences(dir, { unknownKey: 1 }), /不支持的偏好字段/)
    await assert.rejects(() => updatePreferences(dir, {}), /至少提供一个偏好字段/)
  } finally {
    await cleanup()
  }
})

test('助教风格注入教学指令且不污染 split_to_cards 结构化拆卡', () => {
  const profile = {
    examTarget: { label: '2027年4月首考' },
    courses: [{ code: '00037', name: '美学' }],
  }
  const today = {
    date: '2026-12-14',
    weekdayCN: '周一',
    weekNo: 9,
    daysToExam: 117,
    focusMinutes: 25,
    weekFocusMinutes: 120,
    weekActiveDays: 4,
    blocks: [],
  }

  const socraticPrompt = buildAssistantPrompt({ action: 'teach_today', profile, today, tutorStyle: 'socratic' })
  assert.ok(socraticPrompt.includes('【助教风格：引导】'))
  assert.ok(socraticPrompt.includes('苏格拉底'))

  const examPrompt = buildAssistantPrompt({ action: 'quiz_today', profile, today, tutorStyle: 'exam' })
  assert.ok(examPrompt.includes('【助教风格：实战】'))

  const splitPrompt = buildAssistantPrompt({
    action: 'split_to_cards',
    profile,
    today,
    courseCode: '00037',
    sourceText: '审美活动是人类最高级的精神活动之一。',
    tutorStyle: 'socratic',
  })
  assert.ok(!splitPrompt.includes('【助教风格：'), 'split_to_cards 不应注入助教风格以免破坏固定格式')

  assert.equal(resolveTutorStyle(''), 'direct')
  assert.ok(getTutorStyleInstruction('direct').includes('直讲'))
  assert.ok(getQuizStyleInstruction('socratic').includes('全部 3 道题'))
  assert.throws(() => resolveTutorStyle('bad_style'), /不支持的助教风格/)
  // P2-03: 非法对象（含 toString: 0）不应触发 TypeError 500，而应抛 400 INVALID_INPUT
  assert.throws(() => resolveTutorStyle({ toString: 0 }, { strict: true }), /tutorStyle 必须为字符串/)
  assert.throws(() => resolveTutorStyle('', { strict: true }), /不支持的助教风格/)
})

test('P2-05: 损坏的顶层数组 state.json 拒绝覆盖并报错', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-pref-corrupt-')
  try {
    await mkdir(join(dir, '.workbench'), { recursive: true })
    await writeFile(join(dir, '.workbench/state.json'), '[]\n', 'utf8')
    await assert.rejects(() => updatePreferences(dir, { tutorStyle: 'exam' }), /STATE_CORRUPTED|顶层结构异常/)
  } finally {
    await cleanup()
  }
})
