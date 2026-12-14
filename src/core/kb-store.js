import { createHash } from 'node:crypto'
import { readdir, readFile, rm } from 'node:fs/promises'
import { basename, extname, join, relative, sep } from 'node:path'
import { readJsonIfExists, updateFileAtomic } from './atomic-fs.js'
import { assertSafeMarkdownTarget, resolveSafePath, WorkbenchError } from './workspace.js'

export const KB_INDEX_REL_PATH = '.workbench/kb-index.json'
export const KB_ROOT_DIR = '06-资料'
const DOC_ID_RE = /^[a-f0-9]{16}$/

export const DOC_TYPES = ['textbook', 'handout', 'cram', 'exam', 'syllabus', 'other']
const ALLOWED_DOC_TYPES = new Set(DOC_TYPES)

/**
 * 结合标题关键词与正文结构特征，自动区分：
 * - textbook（教材）
 * - handout（讲义）
 * - cram（串讲知识点 / 冲刺背诵）
 * - exam（真题 / 习题试卷）
 * - syllabus（考纲 / 考试计划）
 * - other（其他资料）
 */
export function classifyKbDoc(title = '', content = '') {
  const t = String(title || '').toLowerCase()
  const c = String(content || '').slice(0, 6000)

  const scores = { textbook: 0, handout: 0, cram: 0, exam: 0, syllabus: 0 }

  // 1. 标题强信号
  if (/真题|试卷|模拟题|模拟卷|押题卷|选择题|练习题|习题|自测/.test(t)) scores.exam += 6
  if (/串讲|冲刺|高频|必背|核心考点|知识点汇总|押题|速记|口诀|密押/.test(t)) scores.cram += 6
  if (/讲义|课件|网课|笔记|导学|精讲|课堂|ppt/.test(t)) scores.handout += 6
  if (/教材|课本|通史|概论|原书|第[一二三四五六七八九十\d]+章/.test(t)) scores.textbook += 4
  if (/考纲|大纲|考试说明|专业计划|日程|评分标准/.test(t)) scores.syllabus += 6

  // 2. 正文结构特征
  const choiceMatches = (c.match(/(?:^|\n)\s*[A-D][\.、．\s]/g) || []).length
  if (choiceMatches >= 4) scores.exam += 5
  if (/单项选择题|多项选择题|名词解释题|简答题|论述题|【参考答案】|正确答案/.test(c)) scores.exam += 4

  if (/识记|领会|简单应用|综合应用|考核知识点|考核要求/.test(c)) scores.syllabus += 5
  if (/★|☆|【高频】|【必背】|口诀|速记|考频|常考年份/.test(c)) scores.cram += 4
  if (/【考点|知识点\s*\d+|老师提示|课堂小结|本节重点/.test(c)) scores.handout += 4

  const paraLen = c.split(/\n{2,}/).filter((p) => p.trim().length >= 80).length
  if (paraLen >= 3 && choiceMatches < 2) scores.textbook += 3

  let best = 'other'
  let max = 0
  for (const [k, v] of Object.entries(scores)) {
    if (v > max) {
      max = v
      best = k
    }
  }
  return max >= 3 ? best : 'other'
}

export function computeDocId(relPath) {
  return createHash('sha256').update(String(relPath).replace(/\\/g, '/'), 'utf8').digest('hex').slice(0, 16)
}

function sanitizeFilenameSegment(raw, fallback = '未命名资料') {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[\\/:*?"<>|\0]/g, '-')
    .replace(/\s+/g, ' ')
    .slice(0, 80)
  return cleaned || fallback
}

async function readKbIndex(root) {
  const filePath = resolveSafePath(root, KB_INDEX_REL_PATH)
  const data = await readJsonIfExists(filePath)
  if (!data || typeof data !== 'object' || Array.isArray(data) || !data.docs || typeof data.docs !== 'object') {
    return { schemaVersion: 1, docs: {} }
  }
  return data
}

async function scanMarkdownFiles(root, dirRel, acc = []) {
  let absDir
  try {
    absDir = resolveSafePath(root, dirRel)
  } catch {
    return acc
  }
  let entries = []
  try {
    entries = await readdir(absDir, { withFileTypes: true })
  } catch (err) {
    if (err && err.code === 'ENOENT') return acc
    return acc
  }
  for (const ent of entries) {
    if (ent.name.startsWith('.') || ent.isSymbolicLink()) continue
    const childRel = join(dirRel, ent.name)
    if (ent.isDirectory()) {
      await scanMarkdownFiles(root, childRel, acc)
    } else if (ent.isFile() && extname(ent.name).toLowerCase() === '.md') {
      acc.push(childRel.split(sep).join('/'))
    }
  }
  return acc
}

function inferCourseFromRelPath(relPath, profile) {
  const norm = String(relPath).replace(/\\/g, '/')
  for (const c of profile.courses || []) {
    if (c.code && norm.includes(c.code)) return c.code
  }
  return ''
}

function buildSnippet(content, keyword) {
  const text = String(content || '').replace(/\s+/g, ' ').trim()
  if (!keyword) return text.slice(0, 140)
  const lower = text.toLowerCase()
  const idx = lower.indexOf(keyword.toLowerCase())
  if (idx === -1) return text.slice(0, 140)
  const start = Math.max(0, idx - 40)
  const end = Math.min(text.length, idx + keyword.length + 80)
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`
}

export async function listKbDocs(root, profile, filters = {}) {
  const index = await readKbIndex(root)
  const diskFiles = await scanMarkdownFiles(root, KB_ROOT_DIR)
  const docs = []
  const warnings = []

  const courseFilter = typeof filters.course === 'string' ? filters.course.trim() : ''
  const docTypeFilter = typeof filters.docType === 'string' ? filters.docType.trim() : ''
  const kw = typeof filters.q === 'string' ? filters.q.trim() : ''

  for (const relPath of diskFiles) {
    const docId = computeDocId(relPath)
    const meta = Object.hasOwn(index.docs, docId) ? index.docs[docId] : null
    let content = ''
    try {
      const abs = assertSafeMarkdownTarget(root, relPath, '知识库文档')
      content = await readFile(abs, 'utf8')
    } catch (err) {
      warnings.push(`读取知识库文件 ${relPath} 失败: ${err.message}`)
      continue
    }

    const courseCode = meta?.courseCode || inferCourseFromRelPath(relPath, profile)
    const title = meta?.title || basename(relPath, '.md')
    const tags = Array.isArray(meta?.tags) ? meta.tags : []
    const sourceType = meta?.sourceType || 'text'
    const docType = ALLOWED_DOC_TYPES.has(meta?.docType) ? meta.docType : classifyKbDoc(title, content)
    const updatedAt = meta?.updatedAt || null

    if (courseFilter && courseCode !== courseFilter) continue
    if (docTypeFilter && docType !== docTypeFilter) continue
    if (kw) {
      const hay = `${title} ${courseCode} ${docType} ${tags.join(' ')} ${content}`.toLowerCase()
      if (!hay.includes(kw.toLowerCase())) continue
    }

    docs.push({
      docId,
      courseCode,
      title,
      relPath,
      sourceType,
      docType,
      tags,
      charCount: content.length,
      snippet: buildSnippet(content, kw),
      updatedAt,
    })
  }

  docs.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')) || a.title.localeCompare(b.title))
  return { items: docs, total: docs.length, warnings }
}

export async function readKbDoc(root, profile, docId) {
  if (typeof docId !== 'string' || !DOC_ID_RE.test(docId)) {
    throw new WorkbenchError('INVALID_INPUT', 'docId 格式无效', 400)
  }
  const { items } = await listKbDocs(root, profile)
  const found = items.find((d) => d.docId === docId)
  if (!found) {
    throw new WorkbenchError('DOC_NOT_FOUND', `未找到知识库文档: ${docId}`, 404)
  }
  const abs = assertSafeMarkdownTarget(root, found.relPath, '知识库文档')
  const content = await readFile(abs, 'utf8')
  return { ...found, content }
}

export async function saveKbDoc(root, profile, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new WorkbenchError('INVALID_INPUT', '参数必须为对象', 400)
  }
  const courseCode = typeof input.courseCode === 'string' ? input.courseCode.trim() : ''
  const title = typeof input.title === 'string' ? input.title.trim() : ''
  const content = typeof input.content === 'string' ? input.content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim() : ''
  const sourceType = ['image', 'pdf', 'text'].includes(input.sourceType) ? input.sourceType : 'text'
  const requestedType = typeof input.docType === 'string' ? input.docType.trim() : ''
  const docType = requestedType && requestedType !== 'auto' && ALLOWED_DOC_TYPES.has(requestedType)
    ? requestedType
    : classifyKbDoc(title, content)
  const tags = Array.isArray(input.tags)
    ? input.tags.filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim().slice(0, 40)).slice(0, 10)
    : []

  if (!title || title.length > 120) throw new WorkbenchError('INVALID_INPUT', '文档标题不能为空且不超过 120 字', 400)
  if (!content || content.length > 200_000) throw new WorkbenchError('INVALID_INPUT', '文档正文不能为空且不超过 200,000 字', 400)

  let relPath = ''
  if (typeof input.docId === 'string' && DOC_ID_RE.test(input.docId)) {
    const existing = await readKbDoc(root, profile, input.docId)
    relPath = existing.relPath
  } else {
    const course = (profile.courses || []).find((c) => c.code === courseCode)
    const courseFolder = course
      ? sanitizeFilenameSegment(`${course.code}-${course.name}`, course.code)
      : sanitizeFilenameSegment(courseCode || '通用资料', '通用资料')
    const safeFile = `${sanitizeFilenameSegment(title)}.md`
    relPath = `${KB_ROOT_DIR}/${courseFolder}/${safeFile}`
  }

  const filePath = assertSafeMarkdownTarget(root, relPath, '知识库文档')
  await updateFileAtomic(filePath, () => `${content}\n`)

  const docId = computeDocId(relPath)
  const nowIso = new Date().toISOString()
  const indexPath = resolveSafePath(root, KB_INDEX_REL_PATH)

  await updateFileAtomic(indexPath, (raw) => {
    const parsed = raw ? JSON.parse(raw) : { schemaVersion: 1, docs: {} }
    const docsMap = parsed && typeof parsed.docs === 'object' && !Array.isArray(parsed.docs) ? parsed.docs : {}
    docsMap[docId] = {
      docId,
      courseCode,
      title,
      relPath,
      sourceType,
      docType,
      tags,
      charCount: content.length,
      updatedAt: nowIso,
    }
    return `${JSON.stringify({ schemaVersion: 1, docs: docsMap }, null, 2)}\n`
  })

  return {
    docId,
    courseCode,
    title,
    relPath,
    sourceType,
    docType,
    tags,
    charCount: content.length,
    content,
    updatedAt: nowIso,
  }
}

export async function deleteKbDoc(root, profile, docId) {
  const existing = await readKbDoc(root, profile, docId)
  const abs = assertSafeMarkdownTarget(root, existing.relPath, '知识库文档')
  await rm(abs, { force: true })

  const indexPath = resolveSafePath(root, KB_INDEX_REL_PATH)
  await updateFileAtomic(indexPath, (raw) => {
    const parsed = raw ? JSON.parse(raw) : { schemaVersion: 1, docs: {} }
    const docsMap = parsed && typeof parsed.docs === 'object' && !Array.isArray(parsed.docs) ? parsed.docs : {}
    delete docsMap[docId]
    return `${JSON.stringify({ schemaVersion: 1, docs: docsMap }, null, 2)}\n`
  })
  return { deleted: true, docId, relPath: existing.relPath }
}
