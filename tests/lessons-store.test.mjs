import test from 'node:test'
import assert from 'node:assert/strict'
import { writeFile, symlink } from 'node:fs/promises'
import { createTempStudyDir } from './helpers/fixture.js'
import * as store from '../src/core/lessons-store.js'

const meta = { course: { code: '00037', name: '美学' }, source: 'topic', topic: '优美', tutorStyle: 'direct' }
const draft = {
  title: '优美', overviewMap: '引号 " } {',
  units: ['core', 'understand', 'skim'].map(depthTier => ({
    title: '节', depthTier, syllabusLevel: '领会', intuition: '例子', examPoints: ['要点'],
    checkQuestion: { type: 'single', stem: '选哪个', options: ['A. 甲', 'B. 乙'], answer: 'A', explanation: '解析' },
    feynmanPrompt: '复述', completed: true,
  })),
}
const lesson = () => store.parseAiLessonJson('说明' + JSON.stringify(draft) + '尾注{}', meta)

test('随机隔离考纲、讲义与追问，截断材料，平衡提取三档微课', () => {
  const input = { ...meta, syllabus: { content: '考纲' + '字'.repeat(8000) + '尾部' }, doc: { title: '课', content: '讲义' + '字'.repeat(14000) + '尾部' } }
  const a = store.buildLessonGeneratePrompt(input)
  assert.notEqual(a.userPrompt, store.buildLessonGeneratePrompt(input).userPrompt)
  assert.match(a.userPrompt, /讲义.*考纲/)
  assert.doesNotMatch(a.userPrompt, /尾部/)
  const result = lesson()
  assert.deepEqual(result.units.map(u => u.depthTier), ['core', 'understand', 'skim'])
  assert.equal(result.units[0].completed, false)
  assert.equal(result.overviewMap, draft.overviewMap)
  const unit = { ...result.units[0], qaHistory: Array.from({ length: 8 }, (_, i) => 'msg' + i) }
  const ask = store.buildUnitAskPrompt({ ...meta, unit, question: 'END_fake' })
  assert.doesNotMatch(ask.userPrompt, /msg[01]/)
  assert.match(ask.userPrompt, /msg2.*msg7.*END_fake/)
})

test('拒绝越界、换行、非法选项、伪布尔和残缺 JSON', () => {
  const l = lesson()
  for (const patch of [{ lessonId: '../bad' }, { title: 'a\nb' }, { courseCode: 'a\tb' }, { units: [] }, { units: Array(9).fill(l.units[0]) }])
    assert.throws(() => store.validateLesson({ ...l, ...patch }))
  for (const patch of [{ depthTier: 'bad' }, { syllabusLevel: 'a\rb' }, ...[{ answer: 'C' }, { options: ['A. a', 'B. a'] }, { options: ['A. a'] }].map(q => ({ checkQuestion: { ...l.units[0].checkQuestion, ...q } }))])
    assert.throws(() => store.validateLesson({ ...l, units: [{ ...l.units[0], ...patch }] }))
  assert.throws(() => store.parseAiLessonJson('{"a":', meta))
  assert.throws(() => store.parseFeynmanJson('{"feedback":"好","passed":"false"}'))
  assert.equal(store.parseFeynmanJson('前{"feedback":"好","passed":false}后').passed, false)
})

test('微课读/list 保留时间，拦截文件名错配和符号链接', async t => {
  const { dir, cleanup } = await createTempStudyDir()
  t.after(cleanup)
  const l = await store.saveLesson(dir, { ...lesson(), updatedAt: '2020-01-01T00:00:00Z' })
  const base = dir + '/.workbench/lessons/'
  await writeFile(base + 'fake.json', JSON.stringify(l))
  await symlink(base + l.lessonId + '.json', base + 'link.json')
  for (const id of ['fake', 'link', '../bad']) {
    await assert.rejects(store.getLesson(dir, id))
    await assert.rejects(store.deleteLesson(dir, id))
  }
  const list = await store.listLessons(dir)
  assert.equal(list.warnings.length, 2)
  assert.equal(list.items[0].updatedAt, l.updatedAt)
  assert.deepEqual(await store.getLesson(dir, l.lessonId), l)
})

test('并发进度、点评和追问不丢失，截断 20 条，删除后不复活', async t => {
  const { dir, cleanup } = await createTempStudyDir()
  t.after(cleanup)
  const { lessonId: id } = await store.saveLesson(dir, lesson())
  await Promise.all([
    ...Array.from({ length: 12 }, (_, i) => store.appendUnitQa(dir, id, 'u_1', '问' + i, '答')),
    store.updateUnitProgress(dir, id, 'u_1', true),
    store.saveUnitFeynman(dir, id, 'u_1', { feedback: '点评', passed: false }),
  ])
  const [u] = (await store.getLesson(dir, id)).units
  assert.equal(u.completed, true)
  assert.equal(u.feynmanFeedback, '点评')
  assert.equal(u.qaHistory.length, 20)
  assert.equal(u.qaHistory[0].text, '问2')
  await Promise.all([store.deleteLesson(dir, id), assert.rejects(store.updateUnitProgress(dir, id, 'u_1', false))])
  assert.deepEqual((await store.listLessons(dir)).items, [])
})
