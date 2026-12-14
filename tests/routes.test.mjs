import assert from 'node:assert/strict'
import test from 'node:test'
import { API_BASE, registerWorkbenchRoutes } from '../src/api/routes.js'
import { createTempStudyDir } from './helpers/fixture.js'

function createMockDshContext() {
  const registered = new Map()
  const ctx = {
    connection: {
      fetch: {
        register({ path, methods, fetch }) {
          for (const method of methods) {
            registered.set(`${method} ${path}`, fetch)
          }
          return () => {
            for (const method of methods) registered.delete(`${method} ${path}`)
          }
        },
      },
    },
  }
  async function call(method, path, body) {
    const pathname = path.split('?')[0]
    const handler = registered.get(`${method} ${pathname}`)
    assert.ok(handler, `Route not registered: ${method} ${pathname}`)
    const req = new Request(`http://localhost${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    const res = await handler(req)
    return { status: res.status, json: await res.json() }
  }
  return { ctx, call, registered }
}

test('Host HTTP API end-to-end flow across all 4 modules', async () => {
  const { dir, cleanup } = await createTempStudyDir()
  const { ctx, call, registered } = createMockDshContext()
  const dispose = registerWorkbenchRoutes(ctx, () => dir)

  try {
    // 1. Uninitialized overview
    const ov0 = await call('GET', `${API_BASE}/overview`)
    assert.equal(ov0.status, 200)
    assert.equal(ov0.json.data.initialized, false)

    // 2. Init template
    const initRes = await call('POST', `${API_BASE}/profile/init`, { templateId: 'zhejiang-chinese-202704' })
    assert.equal(initRes.status, 201)

    // 3. Overtime, checkin & focus
    const otRes = await call('POST', `${API_BASE}/today/overtime`, { date: '2026-12-14', enabled: true })
    assert.equal(otRes.json.data.overtimeMode, true)
    await call('POST', `${API_BASE}/today/checkin`, { date: '2026-12-14', blockId: 'ot-vocab', done: true })
    const focusRes = await call('POST', `${API_BASE}/today/focus`, { date: '2026-12-14', courseCode: '00037', mode: 'pomodoro', minutes: 25 })
    assert.equal(focusRes.status, 201)

    // 4. Cards create & SM-2 review
    const cardRes = await call('POST', `${API_BASE}/cards/create`, {
      courseCode: '00037',
      tag: '绪论',
      question: '鲍姆嘉通出版《美学》的年份？',
      answer: '1750 年',
    })
    assert.equal(cardRes.status, 201)
    const cardId = cardRes.json.data.card.cardId
    const revRes = await call('POST', `${API_BASE}/cards/review`, { cardId, quality: 4, date: '2026-12-14' })
    assert.equal(revRes.json.data.sm2.dueDate, '2026-12-15')

    // 5. Mistakes create, status update & prompt build
    const misRes = await call('POST', `${API_BASE}/mistakes/create`, {
      date: '2026-12-14',
      course: '00538 中国古代文学史（一）',
      questionType: '单选',
      topic: '《诗经》篇数',
      myAnswer: '320',
      standardAnswer: '305 篇',
      reason: '数字记错',
    })
    assert.equal(misRes.status, 201)
    const mistakeId = misRes.json.data.mistake.mistakeId

    async function checkCounts(pending, reviewing, mastered) {
      const overview = (await call('GET', `${API_BASE}/overview`)).json.data
      const dock = (await call('GET', `${API_BASE}/dock-summary`)).json.data
      const list = (await call('GET', `${API_BASE}/mistakes?status=pending`)).json.data
      assert.deepEqual(list.summary, { total: 1, pending, reviewing, mastered, unmastered: pending + reviewing })
      assert.equal(list.items.length, pending)
      assert.deepEqual(overview.mistakesSummary, list.summary)
      assert.equal(overview.coursesSummary.find(c => c.code === '00538').mistakesPending, pending)
      assert.equal(dock.mistakesPending, pending)
    }
    await checkCounts(1, 0, 0)
    const stRes = await call('POST', `${API_BASE}/mistakes/status`, { mistakeId, status: 'reviewing', incrementReview: true })
    assert.equal(stRes.json.data.status, 'reviewing')
    await checkCounts(0, 1, 0)
    await call('POST', `${API_BASE}/mistakes/status`, { mistakeId, status: 'mastered' })
    await checkCounts(0, 0, 1)

    const promptRes = await call('POST', `${API_BASE}/prompts/build`, { action: 'quiz_today', date: '2026-12-14' })
    assert.equal(promptRes.status, 200)
    assert.match(promptRes.json.data.prompt, /采分点/)

    // 6. Invalid input returns 400
    const badRes = await call('POST', `${API_BASE}/cards/review`, { cardId, quality: 99 })
    assert.equal(badRes.status, 400)
    assert.equal(badRes.json.ok, false)
  } finally {
    dispose()
    assert.equal(registered.size, 0)
    await cleanup()
  }
})

test('v1.2.0 HTTP API: preferences, dock-summary, masterySummary and ?tag= filter', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-v12-routes-')
  const { ctx, call } = createMockDshContext()
  const dispose = registerWorkbenchRoutes(ctx, () => dir)

  try {
    // 未初始化时 dock-summary 安全返回 initialized: false；PUT /preferences 返回 404
    const dock0 = await call('GET', `${API_BASE}/dock-summary?date=2026-12-14`)
    assert.equal(dock0.status, 200)
    assert.equal(dock0.json.data.initialized, false)
    const prefUninit = await call('PUT', `${API_BASE}/preferences`, { tutorStyle: 'exam' })
    assert.equal(prefUninit.status, 404)

    await call('POST', `${API_BASE}/profile/init`, { templateId: 'zhejiang-chinese-202704' })

    // 偏好设置更新与非法拦截
    const prefOk = await call('PUT', `${API_BASE}/preferences`, { tutorStyle: 'exam', quizWrongImportMode: 'auto' })
    assert.equal(prefOk.status, 200)
    assert.equal(prefOk.json.data.preferences.tutorStyle, 'exam')
    assert.equal(prefOk.json.data.preferences.quizWrongImportMode, 'auto')
    assert.equal(prefOk.json.data.preferences.openWorkbenchOnStart, true)
    assert.equal(prefOk.json.data.preferences.ttsConfig.mode, 'browser')

    const prefBad = await call('PUT', `${API_BASE}/preferences`, { tutorStyle: 'unknown' })
    assert.equal(prefBad.status, 400)

    // 非法 tutorStyle 覆盖参数（含对象与空串）必须返回 400 而非 500（P2-03）
    const badStylePrompt = await call('POST', `${API_BASE}/prompts/build`, { action: 'teach_today', tutorStyle: { toString: 0 } })
    assert.equal(badStylePrompt.status, 400)
    const emptyStylePrompt = await call('POST', `${API_BASE}/prompts/build`, { action: 'teach_today', tutorStyle: '' })
    assert.equal(emptyStylePrompt.status, 400)

    // 助教指令自动读取持久化风格
    const promptRes = await call('POST', `${API_BASE}/prompts/build`, { action: 'teach_today', date: '2026-12-14' })
    assert.equal(promptRes.status, 200)
    assert.equal(promptRes.json.data.tutorStyle, 'exam')
    assert.match(promptRes.json.data.prompt, /【助教风格：实战】/)

    // 创建同科不同标签的 3 张卡并复习 1 张（评 1 分制造短板）
    const c1 = await call('POST', `${API_BASE}/cards/create`, {
      courseCode: '00037',
      tag: '审美形态',
      question: '崇高的本质特征？',
      answer: '粗犷巨大与痛感转化。',
    })
    await call('POST', `${API_BASE}/cards/create`, {
      courseCode: '00037',
      tag: '审美形态',
      question: '优美的本质特征？',
      answer: '和谐静穆。',
    })
    await call('POST', `${API_BASE}/cards/create`, {
      courseCode: '00037',
      tag: '美育理论',
      question: '美育的核心特征？',
      answer: '寓教于乐与潜移默化。',
    })
    await call('POST', `${API_BASE}/cards/review`, { cardId: c1.json.data.card.cardId, quality: 1, date: '2026-12-14' })

    // overview 返回 masterySummary 与 preferences
    const ov = await call('GET', `${API_BASE}/overview?date=2026-12-14`)
    assert.equal(ov.status, 200)
    assert.equal(ov.json.data.preferences.tutorStyle, 'exam')
    assert.equal(ov.json.data.masterySummary.weakestTopics.length, 1)
    assert.equal(ov.json.data.masterySummary.weakestTopics[0].tag, '审美形态')
    assert.equal(ov.json.data.masterySummary.weakestTopics[0].coveragePct, 50)
    assert.ok(ov.json.data.masterySummary.weakestTopics[0].weakestScore <= 35)

    // cards/due 支持 ?tag= 精准筛选（同科存在 3 张卡，筛选 审美形态 只返回 2 张）
    const dueByTag = await call('GET', `${API_BASE}/cards/due?course=00037&tag=${encodeURIComponent('审美形态')}&includeAll=true&date=2026-12-14`)
    assert.equal(dueByTag.status, 200)
    assert.equal(dueByTag.json.data.items.length, 2)
    assert.ok(dueByTag.json.data.items.every((it) => it.tag === '审美形态'))

    // dock-summary 轻量接口返回一致统计
    await call('POST', `${API_BASE}/today/checkin`, { date: '2026-12-14', blockId: 'en-am', done: true })
    const dock1 = await call('GET', `${API_BASE}/dock-summary?date=2026-12-14`)
    assert.equal(dock1.status, 200)
    assert.equal(dock1.json.data.initialized, true)
    assert.equal(dock1.json.data.dueToday, 2)
    assert.equal(dock1.json.data.streakDays, 1)
    assert.equal(dock1.json.data.tutorStyle, 'exam')
  } finally {
    dispose()
    await cleanup()
  }
})

test('P1-03 & P1-04: kb/ai-action 支持 outline/summarize 双别名，且 quiz 严格校验 JSON 与风格分离', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-v12-kb-ai-')
  let nextLlmReply = '框架总结文本'
  let lastSystemPrompt = ''
  const mockLlm = {
    listProviders: async () => ['mock-account'],
    listModels: async () => ['mock-flash'],
    stream: async ({ system }) => {
      lastSystemPrompt = String(system || '')
      return { text: nextLlmReply, model: 'mock-flash' }
    },
  }
  const { ctx, call } = createMockDshContext()
  ctx.get = (name) => (name === 'llm' ? mockLlm : null)
  const dispose = registerWorkbenchRoutes(ctx, () => dir)

  try {
    await call('POST', `${API_BASE}/profile/init`, { templateId: 'zhejiang-chinese-202704' })
    await call('PUT', `${API_BASE}/preferences`, { tutorStyle: 'socratic' })
    const saved = await call('POST', `${API_BASE}/kb/save`, {
      courseCode: '00037',
      title: '美学基础测试文档',
      content: '美学是研究审美活动的学科，核心在于审美经验。',
    })
    assert.equal(saved.status, 201)
    const docId = saved.json.data.doc.docId

    // outline 规范动作与 summarize 兼容别名均返回 200
    const outRes = await call('POST', `${API_BASE}/kb/ai-action`, { docId, action: 'outline' })
    assert.equal(outRes.status, 200)
    assert.equal(outRes.json.data.tutorStyle, 'socratic')
    assert.match(lastSystemPrompt, /苏格拉底/)

    const sumRes = await call('POST', `${API_BASE}/kb/ai-action`, { docId, action: 'summarize' })
    assert.equal(sumRes.status, 200)

    // socratic 风格下的 quiz 应使用专用 quizInstruction（要求一次性完整输出 3 题 JSON）
    nextLlmReply = JSON.stringify({
      items: [
        { title: '第 1 题', question: '美学研究对象是什么？', answer: '审美活动', explanation: '引导思考：从核心概念出发。' },
      ],
    })
    const quizOk = await call('POST', `${API_BASE}/kb/ai-action`, { docId, action: 'quiz' })
    assert.equal(quizOk.status, 200)
    assert.equal(quizOk.json.data.items.length, 1)
    assert.match(lastSystemPrompt, /全部 3 道题/)

    // 当模型未输出合法 JSON 题集时返回 502 AI_PARSE_FAILED，不伪造成功
    nextLlmReply = '请问你认为美学是什么？'
    const quizBad = await call('POST', `${API_BASE}/kb/ai-action`, { docId, action: 'quiz' })
    assert.equal(quizBad.status, 502)
    assert.equal(quizBad.json.error.code, 'AI_PARSE_FAILED')
  } finally {
    dispose()
    await cleanup()
  }
})

test('v1.3.0 HTTP API: 模拟测验组卷、SM-2联动、auto/confirm 错题入库、历史查询与 A4 试卷导出', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-v13-quiz-')
  const { ctx, call, registered } = createMockDshContext()
  const dispose = registerWorkbenchRoutes(ctx, () => dir)

  try {
    await call('POST', `${API_BASE}/profile/init`, { templateId: 'zhejiang-chinese-202704' })
    const c1 = await call('POST', `${API_BASE}/cards/create`, {
      courseCode: '00037',
      tag: '审美形态',
      question: '优美的本质特征是什么？',
      answer: '和谐静穆、形式感强。',
    })
    const cardId = c1.json.data.card.cardId

    // 1. 本地背诵卡抽考组卷
    const genRes = await call('POST', `${API_BASE}/quiz/generate`, {
      source: 'local_cards',
      courseCode: '00037',
      count: 3,
      date: '2026-12-14',
    })
    assert.equal(genRes.status, 200)
    const paper = genRes.json.data.paper
    assert.equal(paper.items.length, 1)
    assert.equal(paper.items[0].sourceCardId, cardId)

    // 2. 默认 confirm 模式下交卷（自评「不会」-> 同步 SM-2 quality=1，不自动入库）
    const comp1 = await call('POST', `${API_BASE}/quiz/complete`, {
      attemptId: 'att_first_1',
      paper,
      answers: { [paper.items[0].id]: '记不清了' },
      subjectiveGrades: { [paper.items[0].id]: { selfRating: 'again', reason: '漏答核心特征' } },
      durationSec: 120,
      recordFocus: true,
      syncCards: true,
      date: '2026-12-14',
    })
    assert.equal(comp1.status, 201)
    assert.equal(comp1.json.data.syncedCardsCount, 1)
    assert.equal(comp1.json.data.autoImported, null)
    assert.equal(comp1.json.data.wrongItems.length, 1)

    // P0-01: 相同 attemptId 并发/重放交卷幂等返回，绝不产生重复历史或重复 SM-2 同步
    const replay = await call('POST', `${API_BASE}/quiz/complete`, {
      attemptId: 'att_first_1',
      paper,
      answers: { [paper.items[0].id]: '记不清了' },
      subjectiveGrades: { [paper.items[0].id]: { selfRating: 'again', reason: '漏答核心特征' } },
      durationSec: 120,
      recordFocus: true,
      syncCards: true,
      date: '2026-12-14',
    })
    assert.equal(replay.status, 200)
    assert.equal(replay.json.data.idempotent, true)
    assert.equal(replay.json.data.session.sessionId, comp1.json.data.session.sessionId)

    // P1-06: 缺少主观题批改禁止正式结算
    const incomplete = await call('POST', `${API_BASE}/quiz/complete`, {
      attemptId: 'att_incomplete',
      paper,
      answers: { [paper.items[0].id]: '答了一点' },
      subjectiveGrades: {},
      durationSec: 30,
      date: '2026-12-14',
    })
    assert.equal(incomplete.status, 400)
    assert.equal(incomplete.json.error.code, 'INCOMPLETE_GRADING')

    // P0-02: 非 local_cards 卷或跨科 sourceCardId 均被拦截
    const crossCoursePaper = {
      ...paper,
      paperId: 'paper_cross',
      source: 'ai_course',
    }
    const badSync = await call('POST', `${API_BASE}/quiz/complete`, {
      attemptId: 'att_cross',
      paper: crossCoursePaper,
      answers: { [paper.items[0].id]: '答' },
      subjectiveGrades: { [paper.items[0].id]: { selfRating: 'good' } },
      syncCards: true,
      date: '2026-12-14',
    })
    assert.equal(badSync.status, 400)

    // 3. 手动批量写入错题本（关联 sessionId 自动回写历史 importedMistakesCount）
    const imp1 = await call('POST', `${API_BASE}/quiz/import-mistakes`, {
      sessionId: comp1.json.data.session.sessionId,
      items: comp1.json.data.wrongItems.map((w) => w.mistakePayload),
    })
    assert.equal(imp1.status, 201)
    assert.equal(imp1.json.data.addedCount, 1)

    // 4. 切换为 auto 模式使用新 attemptId 独立重考 -> 同一错题在锁内去重跳过（skippedCount=1）
    await call('PUT', `${API_BASE}/preferences`, { quizWrongImportMode: 'auto' })
    const comp2 = await call('POST', `${API_BASE}/quiz/complete`, {
      attemptId: 'att_second_2',
      paper,
      answers: { [paper.items[0].id]: '还是忘了' },
      subjectiveGrades: { [paper.items[0].id]: { selfRating: 'again' } },
      durationSec: 60,
      syncCards: false,
      date: '2026-12-14',
    })
    assert.equal(comp2.status, 201)
    assert.equal(comp2.json.data.autoImported.skippedCount, 1)

    // 5. 历史记录查询（严格 2 条独立测验，且首条已回写 importedMistakesCount=1）
    const histRes = await call('GET', `${API_BASE}/quiz/history`)
    assert.equal(histRes.status, 200)
    assert.equal(histRes.json.data.items.length, 2)
    assert.equal(histRes.json.data.items[1].importedMistakesCount, 1)

    // 6. A4 仿真试卷导出（返回 text/html）
    const exportHandler = registered.get(`POST ${API_BASE}/quiz/export`)
    const exportReq = new Request(`http://localhost${API_BASE}/quiz/export`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ paper, mode: 'paper' }),
    })
    const exportRes = await exportHandler(exportReq)
    assert.equal(exportRes.status, 200)
    const html = await exportRes.text()
    assert.match(html, /密 封 线 内 不 要 答 题/)
  } finally {
    dispose()
    await cleanup()
  }
})

test('v1.4.0 HTTP API: 模板列表、可视化 meta/courses 更新、analytics 统计与 openWorkbenchOnStart 透传', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-v14-routes-')
  const { ctx, call } = createMockDshContext()
  const dispose = registerWorkbenchRoutes(ctx, () => dir)

  try {
    const tpls = await call('GET', `${API_BASE}/profile/templates`)
    assert.equal(tpls.status, 200)
    assert.ok(tpls.json.data.items.length >= 4)

    await call('POST', `${API_BASE}/profile/init`, { templateId: 'kaoyan-general' })

    const metaRes = await call('PUT', `${API_BASE}/profile/meta`, {
      title: '2027 考研计算机冲刺',
      rules: ['每天 2 小时 408'],
    })
    assert.equal(metaRes.status, 200)
    assert.equal(metaRes.json.data.profile.title, '2027 考研计算机冲刺')

    const coursesRes = await call('PUT', `${API_BASE}/profile/courses`, {
      courses: [
        { code: '408', name: '计算机学科专业基础', credits: 150, color: '#4f46e5' },
        { code: 'EN1', name: '英语一', credits: 100, color: '#10b981' },
      ],
    })
    assert.equal(coursesRes.status, 200)
    assert.equal(coursesRes.json.data.profile.courses.length, 2)

    await call('POST', `${API_BASE}/today/focus`, { date: '2026-12-14', courseCode: '408', mode: 'pomodoro', minutes: 50 })
    const ana = await call('GET', `${API_BASE}/analytics?days=30&date=2026-12-14`)
    assert.equal(ana.status, 200)
    assert.equal(ana.json.data.heatmap.length, 30)
    assert.equal(ana.json.data.stats.totalFocusMinutes, 50)
    assert.equal(ana.json.data.courseFocus30d[0].courseCode, '408')

    await call('PUT', `${API_BASE}/preferences`, { openWorkbenchOnStart: false })
    const dock = await call('GET', `${API_BASE}/dock-summary?date=2026-12-14`)
    assert.equal(dock.status, 200)
    assert.equal(dock.json.data.openWorkbenchOnStart, false)

    // P1-09: GET /analytics 非法 days 参数返回 400
    const badAna = await call('GET', `${API_BASE}/analytics?days=5`)
    assert.equal(badAna.status, 400)
  } finally {
    dispose()
    await cleanup()
  }
})

test('v1.4.0 HTTP API: AI 规划生成（不直接落盘）与 AI 阶段学习诊断', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-v14-ai-')
  let nextReply = ''
  const mockLlm = {
    listProviders: async () => ['mock-account'],
    listModels: async () => ['mock-flash'],
    stream: async () => ({ text: nextReply, model: 'mock-flash' }),
  }
  const { ctx, call } = createMockDshContext()
  ctx.get = (name) => (name === 'llm' ? mockLlm : null)
  const dispose = registerWorkbenchRoutes(ctx, () => dir)

  try {
    const init = await call('POST', `${API_BASE}/profile/init`, { templateId: 'cert-general' })
    const originalTitle = init.json.data.profile.title

    // 1. POST /profile/ai-generate 仅返回规范化草案，不直接覆盖磁盘上的 profile
    nextReply = JSON.stringify({
      title: 'AI 生成的法考方案',
      examTarget: { label: '2027 法考', examDate: '2027-09-18' },
      courses: [
        { code: 'LAW1', name: '民法', credits: 150 },
        { code: 'LAW2', name: '刑法', credits: 150 },
      ],
      weeklySchedule: {
        1: [{ title: '民法总则精讲', courseCode: 'LAW1', minutes: 90 }],
      },
    })
    const genRes = await call('POST', `${API_BASE}/profile/ai-generate`, {
      goalText: '备考 2027 国家统一法律职业资格考试，每天 2 小时',
      examDate: '2027-09-18',
      dailyMinutes: 120,
    })
    assert.equal(genRes.status, 200)
    assert.equal(genRes.json.data.draftProfile.title, 'AI 生成的法考方案')
    assert.equal(genRes.json.data.draftProfile.courses[0].credits, 150)

    // 确认磁盘 profile 未被覆盖
    const afterGen = await call('GET', `${API_BASE}/overview?date=2026-12-14`)
    assert.equal(afterGen.json.data.profile.title, originalTitle)

    // 2. POST /analytics/ai-diagnose 返回阶段诊断文本
    nextReply = '## 阶段诊断\n1. 本周专注稳定\n2. 建议优先补齐民法薄弱考点'
    const diagRes = await call('POST', `${API_BASE}/analytics/ai-diagnose`, { days: 30, date: '2026-12-14' })
    assert.equal(diagRes.status, 200)
    assert.match(diagRes.json.data.diagnosis, /阶段诊断/)
  } finally {
    dispose()
    await cleanup()
  }
})

test('v1.5.0 HTTP API: 真题原卷解析/入库/实考/统计 + 卡片与错题行内编辑与删除', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-v15-routes-')
  let nextReply = ''
  const mockLlm = {
    listProviders: async () => ['mock-account'],
    listModels: async () => ['mock-flash'],
    stream: async () => ({ text: nextReply, model: 'mock-flash' }),
  }
  const { ctx, call } = createMockDshContext()
  ctx.get = (name) => (name === 'llm' ? mockLlm : null)
  const dispose = registerWorkbenchRoutes(ctx, () => dir)

  try {
    await call('POST', `${API_BASE}/profile/init`, { templateId: 'zhejiang-chinese-202704' })

    // 1. 粘贴纯文本 AI 解析真题草案（不直接落盘）
    nextReply = JSON.stringify({
      title: '2024年4月美学真题',
      year: '2024.04',
      durationMinutes: 150,
      items: [
        { type: 'single', tag: '审美形态', score: 2, stem: '优美特征是？', options: ['A. 和谐静穆', 'B. 惊心动魄'], answer: 'A', explanation: '优美偏重和谐' },
      ],
    })
    const parsed = await call('POST', `${API_BASE}/exam-papers/parse`, {
      source: 'pasted_text',
      courseCode: '00037',
      rawText: '2024年4月美学真题：1. 优美特征是？A. 和谐静穆 B. 惊心动魄。答案：A。',
    })
    assert.equal(parsed.status, 200)
    assert.equal(parsed.json.data.draftPaper.items.length, 1)

    // 2. 确认入库 -> 列表可见 -> 启动原卷实考 -> 交卷 -> 列表聚合已刷次数与正确率
    const saved = await call('POST', `${API_BASE}/exam-papers/save`, { paper: parsed.json.data.draftPaper })
    assert.equal(saved.status, 201)
    const paperId = saved.json.data.paper.paperId

    const detail = await call('GET', `${API_BASE}/exam-papers/detail?paperId=${paperId}`)
    assert.equal(detail.status, 200)

    const gen = await call('POST', `${API_BASE}/quiz/generate`, { source: 'exam_paper', examPaperId: paperId })
    assert.equal(gen.status, 200)
    const quizPaper = gen.json.data.paper
    assert.equal(quizPaper.sourcePaperId, paperId)

    const comp = await call('POST', `${API_BASE}/quiz/complete`, {
      attemptId: 'att_ep_1',
      paper: quizPaper,
      answers: { [quizPaper.items[0].id]: 'A' },
      subjectiveGrades: {},
      durationSec: 60,
      date: '2026-12-14',
    })
    assert.equal(comp.status, 201)

    const listed = await call('GET', `${API_BASE}/exam-papers?course=00037`)
    assert.equal(listed.status, 200)
    assert.equal(listed.json.data.items[0].attemptCount, 1)
    assert.equal(listed.json.data.items[0].lastAccuracyPct, 100)

    const delEp = await call('POST', `${API_BASE}/exam-papers/delete`, { paperId })
    assert.equal(delEp.status, 200)

    // 3. 卡片行内编辑与删除
    const cRes = await call('POST', `${API_BASE}/cards/create`, {
      courseCode: '00037',
      tag: '旧标签',
      question: '旧问题',
      answer: '旧答案',
    })
    const cardId = cRes.json.data.card.cardId
    const updCard = await call('POST', `${API_BASE}/cards/update`, {
      courseCode: '00037',
      cardId,
      tag: '新标签',
      question: '新问题',
      answer: '新答案',
    })
    assert.equal(updCard.status, 200)
    assert.equal(updCard.json.data.migratedFrom, cardId)
    const delCard = await call('POST', `${API_BASE}/cards/delete`, {
      courseCode: '00037',
      cardId: updCard.json.data.card.cardId,
    })
    assert.equal(delCard.status, 200)
    assert.equal(delCard.json.data.remainingCount, 0)

    // 4. 错题行内编辑与删除
    const mRes = await call('POST', `${API_BASE}/mistakes/create`, {
      date: '2026-12-14',
      course: '00037 美学',
      topic: '旧考点',
      standardAnswer: '旧采分点',
    })
    const mistakeId = mRes.json.data.mistake.mistakeId
    const updMistake = await call('POST', `${API_BASE}/mistakes/update`, {
      mistakeId,
      topic: '新考点',
      reason: '新原因',
    })
    assert.equal(updMistake.status, 200)
    assert.equal(updMistake.json.data.mistake.topic, '新考点')
    const delMistake = await call('POST', `${API_BASE}/mistakes/delete`, {
      mistakeId: updMistake.json.data.mistake.mistakeId,
    })
    assert.equal(delMistake.status, 200)
    assert.equal(delMistake.json.data.remainingCount, 0)
  } finally {
    dispose()
    await cleanup()
  }
})

test('v1.6.0 HTTP API: AI 20题仿真大卷两阶段分批生成（防撞题）与偏好 ttsConfig 脱敏', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-v16-routes-')
  let callCount = 0
  let secondUserPrompt = ''
  const mockLlm = {
    listProviders: async () => ['mock-account'],
    listModels: async () => ['mock-flash'],
    stream: async ({ userPrompt, messages }) => {
      callCount += 1
      if (callCount === 1) {
        // 第 1 批：12 单选 + 4 多选
        const singles = Array.from({ length: 12 }, (_, i) => ({
          type: 'single',
          tag: `单选考点${i + 1}`,
          score: 2,
          stem: `单选题 ${i + 1}`,
          options: ['A. 1', 'B. 2', 'C. 3', 'D. 4'],
          answer: 'A',
          explanation: '解析',
        }))
        const multis = Array.from({ length: 4 }, (_, i) => ({
          type: 'multiple',
          tag: `多选考点${i + 1}`,
          score: 3,
          stem: `多选题 ${i + 1}`,
          options: ['A. 1', 'B. 2', 'C. 3', 'D. 4'],
          answer: 'AB',
          explanation: '解析',
        }))
        return { text: JSON.stringify({ items: [...singles, ...multis] }), model: 'mock-flash' }
      }
      secondUserPrompt = typeof userPrompt === 'string' ? userPrompt : JSON.stringify(messages || '')
      // 第 2 批：2 名解 + 2 简答
      const terms = Array.from({ length: 2 }, (_, i) => ({
        type: 'term',
        tag: `名解考点${i + 1}`,
        score: 5,
        stem: `名词解释 ${i + 1}`,
        options: [],
        answer: '概念定义',
        explanation: '采分点',
      }))
      const shorts = Array.from({ length: 2 }, (_, i) => ({
        type: 'short',
        tag: `简答考点${i + 1}`,
        score: 10,
        stem: `简答题 ${i + 1}`,
        options: [],
        answer: '要点一；要点二',
        explanation: '采分点',
      }))
      return { text: JSON.stringify({ items: [...terms, ...shorts] }), model: 'mock-flash' }
    },
  }
  const { ctx, call } = createMockDshContext()
  ctx.get = (name) => (name === 'llm' ? mockLlm : null)
  const dispose = registerWorkbenchRoutes(ctx, () => dir)

  try {
    await call('POST', `${API_BASE}/profile/init`, { templateId: 'zhejiang-chinese-202704' })

    // 1. 生成 20 题仿真大卷（验证 2 次分批调用 + 合并 20 题 + 90 分钟时长 + 避开第 1 批考点）
    const genRes = await call('POST', `${API_BASE}/quiz/generate`, {
      source: 'ai_course',
      courseCode: '00037',
      preset: 'full20',
    })
    assert.equal(genRes.status, 200)
    assert.equal(callCount, 2)
    assert.equal(genRes.json.data.paper.items.length, 20)
    assert.equal(genRes.json.data.paper.durationMinutes, 90)
    assert.equal(genRes.json.data.paper.totalScore, 66)
    assert.match(secondUserPrompt, /单选考点1/)

    // P1-05: 验证 AI 生成的 20 题大卷可直接一键存入真题/模拟卷库
    const saveFull = await call('POST', `${API_BASE}/exam-papers/save`, {
      paper: {
        schemaVersion: 1,
        title: genRes.json.data.paper.title,
        courseCode: genRes.json.data.paper.courseCode,
        courseName: genRes.json.data.paper.courseName,
        year: '2026.12',
        durationMinutes: genRes.json.data.paper.durationMinutes,
        sourceType: 'json_import',
        items: genRes.json.data.paper.items,
      },
    })
    assert.equal(saveFull.status, 201)
    assert.equal(saveFull.json.data.paper.totalScore, 66)

    // 2. 更新 ttsConfig 并验证 /overview 脱敏回显
    const prefRes = await call('PUT', `${API_BASE}/preferences`, {
      ttsConfig: {
        mode: 'external',
        baseUrl: 'http://127.0.0.1:8880/v1',
        model: 'kokoro',
        voice: 'zf_xiaoxiao',
        apiKey: 'secret-token',
      },
    })
    assert.equal(prefRes.status, 200)
    assert.equal(prefRes.json.data.preferences.ttsConfig.apiKey, '')
    assert.equal(prefRes.json.data.preferences.ttsConfig.hasApiKey, true)

    const ovRes = await call('GET', `${API_BASE}/overview?date=2026-12-14`)
    assert.equal(ovRes.status, 200)
    assert.equal(ovRes.json.data.preferences.ttsConfig.apiKey, '')
    assert.equal(ovRes.json.data.preferences.ttsConfig.hasApiKey, true)
  } finally {
    dispose()
    await cleanup()
  }
})

test('v2.0.0 HTTP 微课：考纲匹配、开课、进度、点评、追问、删除', async t => {
  const { dir, cleanup } = await createTempStudyDir()
  const { ctx, call } = createMockDshContext()
  const prompts = []
  const draft = JSON.stringify({ title: '审美', overviewMap: '主线', units: [{
    title: '优美', depthTier: 'core', syllabusLevel: '掌握', intuition: '类比', examPoints: ['和谐'],
    checkQuestion: { type: 'short', stem: '特征', answer: '和谐', explanation: '静穆' },
    feynmanPrompt: '复述',
  }] })
  let reply = draft
  const llm = {
    listProviders: async () => ['mock'], listModels: async () => ['mock-flash'],
    stream: async input => {
      prompts.push(JSON.stringify(input.messages || input.userPrompt))
      return { text: reply, model: 'mock-flash' }
    },
  }
  ctx.get = name => name === 'llm' ? llm : null
  const dispose = registerWorkbenchRoutes(ctx, () => dir)
  t.after(async () => { dispose(); await cleanup() })
  const post = (path, body) => call('POST', API_BASE + path, body)
  const get = path => call('GET', API_BASE + '/lessons' + path)
  await post('/profile/init', { templateId: 'zhejiang-chinese-202704' })
  const courseCode = '00037'
  const generate = input => post('/lessons/generate', { courseCode, ...input })
  const fallback = await generate({ source: 'weakest', topic: '形式' })
  assert.equal(fallback.json.data.syllabusUsed, false)
  const save = async (title, docType) => (await post('/kb/save', { title, docType, courseCode, content: title + '正文' })).json.data.doc.docId
  const docId = await save('讲义', 'handout')
  const syllabusDocId = await save('旧纲', 'syllabus')
  await new Promise(resolve => setTimeout(resolve, 5))
  const latest = await save('新纲', 'syllabus')
  const topic = { source: 'topic', topic: '优美' }
  assert.equal((await generate({ ...topic, syllabusDocId: docId })).status, 400)
  assert.equal(prompts.length, 1)
  assert.equal((await generate({ ...topic, syllabusDocId })).json.data.lesson.syllabusDocId, syllabusDocId)
  const created = await generate({ source: 'kb_doc', docId })
  assert.equal(created.status, 201)
  const { lessonId, units } = created.json.data.lesson
  assert.equal(created.json.data.lesson.syllabusDocId, latest)
  assert.match(prompts.at(-1), /讲义正文.*新纲正文/)
  const ids = { lessonId, unitId: units[0].unitId }
  const progress = completed => post('/lessons/progress', { ...ids, completed })
  assert.equal((await progress('false')).status, 400)
  for (const value of [true, false]) assert.equal((await progress(value)).json.data.lesson.units[0].completed, value)
  reply = '{"feedback":"抓住和谐","passed":true}'
  const grade = await post('/lessons/feynman', { ...ids, explanation: '和谐' })
  assert.equal(grade.json.data.passed, true)
  reply = '例如溪水'
  await post('/lessons/ask', { ...ids, quickAction: 'simpler_example' })
  await post('/lessons/ask', { ...ids, question: '还有呢' })
  assert.match(prompts.at(-1), /例如溪水.*还有呢/)
  const detail = () => get('/detail?lessonId=' + lessonId)
  const u = (await detail()).json.data.lesson.units[0]
  assert.equal(u.feynmanFeedback, '抓住和谐')
  assert.equal(u.qaHistory.length, 4)
  const list = (await get('?course=00037')).json.data.items
  assert.equal(list.find(item => item.lessonId === lessonId).completedUnits, 1)
  assert.equal((await post('/lessons/delete', { lessonId })).json.data.deletedLessonId, lessonId)
  assert.equal((await detail()).status, 404)
})
