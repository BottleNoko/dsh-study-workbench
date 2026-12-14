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

    const stRes = await call('POST', `${API_BASE}/mistakes/status`, { mistakeId, status: 'reviewing', incrementReview: true })
    assert.equal(stRes.json.data.status, 'reviewing')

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
