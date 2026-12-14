import assert from 'node:assert/strict'
import test from 'node:test'
import { API_BASE, registerWorkbenchRoutes } from '../src/api/routes.js'
import { classifyKbDoc, deleteKbDoc, listKbDocs, readKbDoc, saveKbDoc } from '../src/core/kb-store.js'
import { initProfile } from '../src/core/profile-store.js'
import { createTempStudyDir } from './helpers/fixture.js'

test('classifyKbDoc distinguishes textbook, handout, cram, exam and syllabus accurately', () => {
  assert.equal(classifyKbDoc('2025年4月美学真题试卷', '一、单项选择题\n1. 题干\nA. 甲\nB. 乙\nC. 丙\nD. 丁'), 'exam')
  assert.equal(classifyKbDoc('考前串讲高频必背知识点', '★【高频】鲍姆嘉通 1750 速记口诀'), 'cram')
  assert.equal(classifyKbDoc('第2讲 精讲课堂讲义', '【考点1】审美活动 本节重点 老师提示'), 'handout')
  assert.equal(classifyKbDoc('00037 美学考试大纲', '考核知识点与考核要求：识记、领会、简单应用、综合应用'), 'syllabus')
  assert.equal(classifyKbDoc('第一章 绪论 教材原文', '美学作为一门独立学科...'), 'textbook')
})

test('kb-store saves, searches fulltext, edits and deletes local markdown docs safely', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-kb-')
  try {
    const profile = await initProfile(dir, { templateId: 'zhejiang-chinese-202704' })

    const saved = await saveKbDoc(dir, profile, {
      courseCode: '00037',
      title: '第一章 美学学科的确立',
      content: '# 绪论\n1750 年鲍姆嘉通出版《美学》，界定为研究感性认识的学科。',
      sourceType: 'image',
      tags: ['拍照OCR'],
    })
    assert.ok(saved.docId)
    assert.match(saved.relPath, /^06-资料\/00037-美学\//)

    // 全文关键词检索
    const hit = await listKbDocs(dir, profile, { course: '00037', q: '感性认识' })
    assert.equal(hit.items.length, 1)
    assert.match(hit.items[0].snippet, /感性认识/)

    const miss = await listKbDocs(dir, profile, { q: '不存在的关键词' })
    assert.equal(miss.items.length, 0)

    // 编辑覆盖原文档不改 docId
    const updated = await saveKbDoc(dir, profile, {
      docId: saved.docId,
      courseCode: '00037',
      title: saved.title,
      content: `${saved.content}\n补充：被尊为美学之父。`,
      sourceType: 'image',
    })
    assert.equal(updated.docId, saved.docId)
    const reloaded = await readKbDoc(dir, profile, saved.docId)
    assert.match(reloaded.content, /美学之父/)

    // 删除文档
    const del = await deleteKbDoc(dir, profile, saved.docId)
    assert.equal(del.deleted, true)
    const afterDel = await listKbDocs(dir, profile)
    assert.equal(afterDel.items.length, 0)
  } finally {
    await cleanup()
  }
})

test('HTTP /kb/refine-and-save gracefully stores OCR text even without LLM', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-kb-api-')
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
    await initProfile(dir, { templateId: 'zhejiang-chinese-202704' })
    const res = await routes.get(`POST ${API_BASE}/kb/refine-and-save`)(
      new Request(`http://localhost${API_BASE}/kb/refine-and-save`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          courseCode: '00538',
          title: '先秦诗经扫描件',
          rawText: '《诗经》现存305篇，按音乐性质分为风、雅、颂。',
          sourceType: 'pdf',
          useAiRefine: true,
        }),
      }),
    )
    assert.equal(res.status, 201)
    const json = await res.json()
    assert.equal(json.ok, true)
    assert.match(json.data.doc.relPath, /^06-资料\/00538-/)
  } finally {
    dispose()
    await cleanup()
  }
})
