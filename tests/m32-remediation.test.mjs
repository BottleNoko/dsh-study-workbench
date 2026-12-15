import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { API_BASE, buildOverviewData, createRouteHandlers } from '../src/api/routes.js'
import { initProfile } from '../src/core/profile-store.js'
import { appendQuizHistory, buildAiQuizPrompts } from '../src/core/quiz-engine.js'
import { resolveWorkspaceRoot } from '../src/core/workspace.js'
import { createTempStudyDir } from './helpers/fixture.js'

test('M32 P0-01: 纯空白环境变量必须报错拒绝，绝不解析为当前工作目录', async () => {
  const prevStudy = process.env.STUDY_WORKBENCH_ROOT
  const prevZikao = process.env.ZIKAO_WORKBENCH_ROOT
  try {
    process.env.STUDY_WORKBENCH_ROOT = '   '
    process.env.ZIKAO_WORKBENCH_ROOT = ''
    assert.throws(
      () => resolveWorkspaceRoot(null, {}),
      (err) => err?.code === 'INVALID_ROOT',
    )

    delete process.env.STUDY_WORKBENCH_ROOT
    process.env.ZIKAO_WORKBENCH_ROOT = ' \t '
    assert.throws(
      () => resolveWorkspaceRoot(null, {}),
      (err) => err?.code === 'INVALID_ROOT',
    )
  } finally {
    if (prevStudy === undefined) delete process.env.STUDY_WORKBENCH_ROOT
    else process.env.STUDY_WORKBENCH_ROOT = prevStudy
    if (prevZikao === undefined) delete process.env.ZIKAO_WORKBENCH_ROOT
    else process.env.ZIKAO_WORKBENCH_ROOT = prevZikao
  }
})

test('M32 P1-01 & P1-02: 定制考期只改 exam 不误改 register，且删改科目同步更新周课表', async () => {
  const { dir: dirA, cleanup: cleanA } = await createTempStudyDir('m32-p101-')
  const { dir: dirB, cleanup: cleanB } = await createTempStudyDir('m32-p102-')
  try {
    // 浙江模板首项为 register，第二/后续项含 exam
    const profA = await initProfile(dirA, {
      templateId: 'zhejiang-chinese-202704',
      customize: { examDate: '2027-10-16' },
    })
    const regDl = profA.deadlines.find((d) => d.category === 'register')
    const examDl = profA.deadlines.find((d) => d.category === 'exam')
    assert.ok(regDl, '应保留 register 时间窗')
    assert.notEqual(regDl.date, '2027-10-16', '不得覆盖 register 报名日期')
    assert.equal(examDl?.date, '2027-10-16', '应精确同步 exam 考试日期')

    // 通用自考模板删除 SUBJ-02/SUBJ-03 并改名 SUBJ-01 -> 数学，再新增一门 SUBJ-04 -> 英语
    const profB = await initProfile(dirB, {
      templateId: 'self-study-general',
      customize: {
        courses: [
          { code: 'SUBJ-01', name: '数学' },
          { code: 'SUBJ-04', name: '英语' },
        ],
      },
    })
    const allBlocks = Object.values(profB.weeklySchedule).flat()
    const validCodes = new Set(['ALL', 'GENERAL', 'SUBJ-01', 'SUBJ-04'])
    for (const blk of allBlocks) {
      assert.ok(validCodes.has(blk.courseCode), `课表不应残留已删科目 ${blk.courseCode}`)
    }
    assert.ok(allBlocks.some((b) => b.courseCode === 'SUBJ-01' && b.title.includes('数学')), '改名后课表标题应同步')
    assert.ok(allBlocks.some((b) => b.courseCode === 'SUBJ-04'), '新增科目应自动补入课表')
  } finally {
    await cleanA()
    await cleanB()
  }
})

test('M32 P1-05: 本节小测 topic 透传到 AI 命题提示词与试卷标题', () => {
  const built = buildAiQuizPrompts({
    source: 'ai_course',
    course: { code: 'SUBJ-01', name: '数学' },
    preset: 'quick5',
    focusTopic: '极限',
  })
  assert.ok(built.title.includes('极限'), `试卷标题应含本节知识点: ${built.title}`)
  assert.ok(built.userPrompt.includes('极限'), 'AI 命题提示词应限定本节知识点')
})

test('M32 P1-06 & P2-03: overview 准确读取 accuracyPct（含 0%），且损坏的 quiz-history.json 写入 warnings', async () => {
  const { dir, cleanup } = await createTempStudyDir('m32-p106-')
  try {
    await initProfile(dir, { templateId: 'self-study-general' })

    // 写入 89% 测验记录
    await appendQuizHistory(dir, {
      sessionId: 'q_89',
      date: '2026-12-15',
      courseCode: 'SUBJ-01',
      courseName: '专业核心课一',
      title: '极限小测',
      source: 'ai_course',
      preset: 'quick5',
      itemCount: 5,
      earnedScore: 17,
      totalScore: 19,
      accuracyPct: 89,
      durationSec: 120,
      wrongCount: 1,
    })
    const ov1 = await buildOverviewData(dir, '2026-12-15')
    assert.equal(ov1.onboardingProgress.quizCount, 1)
    assert.equal(ov1.onboardingProgress.latestQuizPct, 89)

    // 写入 0% 测验记录（最新在最前）
    await appendQuizHistory(dir, {
      sessionId: 'q_0',
      date: '2026-12-15',
      courseCode: 'SUBJ-01',
      courseName: '专业核心课一',
      title: '零分验证',
      source: 'ai_course',
      preset: 'quick5',
      itemCount: 5,
      earnedScore: 0,
      totalScore: 10,
      accuracyPct: 0,
      durationSec: 60,
      wrongCount: 5,
    })
    const ov2 = await buildOverviewData(dir, '2026-12-15')
    assert.equal(ov2.onboardingProgress.quizCount, 2)
    assert.equal(ov2.onboardingProgress.latestQuizPct, 0)

    // 损坏 quiz-history.json（非 JSON 与 JSON null）都必须写入 warnings 而不是静默返回空告警
    await mkdir(join(dir, '.workbench'), { recursive: true })
    await writeFile(join(dir, '.workbench', 'quiz-history.json'), '{', 'utf8')
    const ov3 = await buildOverviewData(dir, '2026-12-15')
    assert.equal(ov3.onboardingProgress.quizCount, 0)
    assert.ok(ov3.warnings.some((w) => w.includes('quiz-history.json')), `预期 warnings 提示损坏，实际: ${JSON.stringify(ov3.warnings)}`)

    await writeFile(join(dir, '.workbench', 'quiz-history.json'), 'null', 'utf8')
    const ov4 = await buildOverviewData(dir, '2026-12-15')
    assert.equal(ov4.onboardingProgress.quizCount, 0)
    assert.ok(ov4.warnings.some((w) => w.includes('quiz-history.json')), `预期 JSON null 也触发 warnings，实际: ${JSON.stringify(ov4.warnings)}`)
  } finally {
    await cleanup()
  }
})

test('M32 P1-02 / P1-08 / P1-09: 默认确认保留全部非课程任务、改名不留简称残留、新增科目无时段冲突', async () => {
  const { dir: d1, cleanup: c1 } = await createTempStudyDir('m32-p108-a-')
  const { dir: d2, cleanup: c2 } = await createTempStudyDir('m32-p108-b-')
  const { dir: d3, cleanup: c3 } = await createTempStudyDir('m32-p109-')
  try {
    // M32-P1-08: 浙江模板原样 customize 提交，任务 ID 集合必须与跳过定制 100% 一致
    const plain = await initProfile(d1, { templateId: 'zhejiang-chinese-202704' })
    const sameCust = await initProfile(d2, {
      templateId: 'zhejiang-chinese-202704',
      customize: {
        title: plain.title,
        examDate: plain.examTarget.examDate,
        courses: plain.courses.map((c) => ({ code: c.code, name: c.name })),
      },
    })
    const idsA = Object.values(plain.weeklySchedule).flat().map((b) => b.id).sort()
    const idsB = Object.values(sameCust.weeklySchedule).flat().map((b) => b.id).sort()
    assert.deepEqual(idsB, idsA, '原样提交定制不得丢失任何 ENGLISH / REVIEW 等非课程任务')

    // P1-02 + M32-P1-09: 职业资格模板改名 CERT-01 且新增 SUBJ-03/04，简称不残留且每天无重复时段
    const prof = await initProfile(d3, {
      templateId: 'cert-general',
      customize: {
        courses: [
          { code: 'CERT-01', name: '物理' },
          { code: 'CERT-02', name: '化学' },
          { code: 'SUBJ-03', name: '生物' },
          { code: 'SUBJ-04', name: '地理' },
        ],
      },
    })
    for (const [dayKey, blocks] of Object.entries(prof.weeklySchedule)) {
      const seenTimes = new Set()
      for (const blk of blocks) {
        if (blk.courseCode === 'CERT-01') {
          assert.ok(blk.title.includes('物理') && !blk.title.includes('核心理论'), `改名后不应残留简称: ${blk.title}`)
        }
        if (blk.time) {
          assert.ok(!seenTimes.has(blk.time), `周 ${dayKey} 出现重叠时段 ${blk.time}`)
          seenTimes.add(blk.time)
        }
      }
    }
    // P1-02 + M32-P1-09 + M32-P2-08: 覆盖公考模板（19:30-20:45 部分重叠检测）、50 门课无空时段、$& 特殊字符字面替换
    const { dir: d4, cleanup: c4 } = await createTempStudyDir('m32-p109-gk-')
    const { dir: d5, cleanup: c5 } = await createTempStudyDir('m32-p208-dollar-')
    try {
      const gkExtraCourses = [
        { code: 'GK-XC', name: '行政职业能力测验' },
        { code: 'GK-SL', name: '申论' },
        ...Array.from({ length: 48 }, (_, i) => ({ code: `EX-${i + 1}`, name: `扩展课${i + 1}` })),
      ]
      const gkProf = await initProfile(d4, {
        templateId: 'gongkao-general',
        customize: { courses: gkExtraCourses },
      })
      const parseRange = (s) => {
        const m = String(s || '').match(/^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/)
        return m ? [Number(m[1]) * 60 + Number(m[2]), Number(m[3]) * 60 + Number(m[4])] : null
      }
      for (const [dayKey, blocks] of Object.entries(gkProf.weeklySchedule)) {
        const ranges = []
        for (const blk of blocks) {
          assert.ok(blk.time && blk.time.trim(), `周 ${dayKey} 任务 ${blk.id} 不得出现空时段`)
          const r = parseRange(blk.time)
          if (r) {
            for (const prev of ranges) {
              assert.ok(!(r[0] < prev[1] && prev[0] < r[1]), `周 ${dayKey} 出现分钟区间重叠: ${blk.time}`)
            }
            ranges.push(r)
          }
        }
      }

      const dollarProf = await initProfile(d5, {
        templateId: 'self-study-general',
        customize: { courses: [{ code: 'SUBJ-01', name: '数学$&' }] },
      })
      const s1Block = Object.values(dollarProf.weeklySchedule).flat().find((b) => b.courseCode === 'SUBJ-01')
      assert.ok(s1Block && s1Block.title.includes('数学$&') && !s1Block.title.includes('专业核心课一'), `特殊字符 $& 必须按字面写入: ${s1Block?.title}`)
    } finally {
      await c4()
      await c5()
    }
  } finally {
    await c1()
    await c2()
    await c3()
  }
})

test('M32 P1-05 HTTP 路由: POST /quiz/generate 将 body.topic 透传给宿主 LLM', async () => {
  const { dir, cleanup } = await createTempStudyDir('m32-quiz-topic-')
  try {
    await initProfile(dir, { templateId: 'self-study-general' })
    let capturedPrompt = ''
    const llmSvc = {
      listModels: () => [{ id: 'mock-model', name: 'Mock Model' }],
      stream: async function* (req) {
        const messages = req?.messages || []
        capturedPrompt = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n')
        yield {
          type: 'text',
          text: JSON.stringify({
            items: [
              { type: 'single', tag: '极限', score: 2, stem: '极限题1', options: ['A. 1', 'B. 2', 'C. 3', 'D. 4'], answer: 'A', explanation: '解析1' },
              { type: 'single', tag: '极限', score: 2, stem: '极限题2', options: ['A. 1', 'B. 2', 'C. 3', 'D. 4'], answer: 'B', explanation: '解析2' },
              { type: 'single', tag: '极限', score: 2, stem: '极限题3', options: ['A. 1', 'B. 2', 'C. 3', 'D. 4'], answer: 'C', explanation: '解析3' },
              { type: 'multiple', tag: '极限', score: 3, stem: '极限多选', options: ['A. 1', 'B. 2', 'C. 3', 'D. 4'], answer: 'AB', explanation: '解析4' },
              { type: 'short', tag: '极限', score: 10, stem: '极限简答', options: [], answer: '采分点', explanation: '解析5' },
            ],
          }),
        }
      },
    }
    const mockCtx = { get: (k) => (k === 'llm' ? llmSvc : null), llm: llmSvc }
    const routes = createRouteHandlers(() => dir, mockCtx)
    const genRoute = routes.find((r) => r.path === `${API_BASE}/quiz/generate`)
    assert.ok(genRoute)
    const res = await genRoute.handler(
      new Request(`http://localhost${API_BASE}/quiz/generate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ source: 'ai_course', courseCode: 'SUBJ-01', preset: 'quick5', topic: '极限' }),
      }),
    )
    const payload = await res.json()
    assert.equal(res.status, 200)
    assert.ok(capturedPrompt.includes('极限'), '宿主 LLM 入参必须包含 topic 极限')
    assert.ok(payload.data.paper.title.includes('极限'), '返回试卷标题应包含 极限')
  } finally {
    await cleanup()
  }
})
