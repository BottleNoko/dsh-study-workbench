import assert from 'node:assert/strict'
import test from 'node:test'
import { initialCardState, isCardDue, reviewCard, sortDueCards } from '../src/core/sm2.js'
import { WorkbenchError } from '../src/core/workspace.js'

test('SM-2 standard progression: rep 0 -> 1d, rep 1 -> 6d, rep 2 -> round(6 * EF)', () => {
  const s0 = initialCardState('2026-12-14')
  const s1 = reviewCard(s0, 4, '2026-12-14')
  assert.equal(s1.repetitions, 1)
  assert.equal(s1.intervalDays, 1)
  assert.equal(s1.dueDate, '2026-12-15')
  assert.equal(s1.easeFactor, 2.5)

  const s2 = reviewCard(s1, 5, '2026-12-15')
  assert.equal(s2.repetitions, 2)
  assert.equal(s2.intervalDays, 6)
  assert.equal(s2.dueDate, '2026-12-21')
  assert.equal(s2.easeFactor, 2.6)

  const s3 = reviewCard(s2, 4, '2026-12-21')
  assert.equal(s3.repetitions, 3)
  assert.equal(s3.intervalDays, Math.round(6 * 2.6)) // 16
  assert.equal(s3.dueDate, '2027-01-06')
})

test('SM-2 lapse resets repetitions and interval without dropping EF below 1.3', () => {
  let state = { repetitions: 4, intervalDays: 30, easeFactor: 1.35, dueDate: '2026-12-14', lapses: 1, lastReviewedAt: '2026-12-01T00:00:00Z' }
  const afterFail = reviewCard(state, 1, '2026-12-14')
  assert.equal(afterFail.repetitions, 0)
  assert.equal(afterFail.intervalDays, 1)
  assert.equal(afterFail.lapses, 2)
  assert.equal(afterFail.easeFactor, 1.35)
  assert.equal(afterFail.dueDate, '2026-12-15')

  // Repeated hard ratings should floor EF at 1.3
  const afterHard = reviewCard({ ...afterFail, easeFactor: 1.32 }, 3, '2026-12-15')
  assert.equal(afterHard.easeFactor, 1.3)
})

test('SM-2 rejects invalid quality and sorts overdue before new before due-today', () => {
  assert.throws(() => reviewCard(null, 6, '2026-12-14'), WorkbenchError)
  assert.throws(() => reviewCard(null, -1, '2026-12-14'), WorkbenchError)
  assert.throws(() => reviewCard(null, 3.5, '2026-12-14'), WorkbenchError)

  assert.equal(isCardDue({ dueDate: '2026-12-14' }, '2026-12-14'), true)
  assert.equal(isCardDue({ dueDate: '2026-12-15' }, '2026-12-14'), false)

  const sorted = sortDueCards([
    { cardId: 'today-old', sm2: { dueDate: '2026-12-14', lastReviewedAt: '2026-12-10T00:00:00Z' } },
    { cardId: 'new-card', sm2: { dueDate: '2026-12-14', lastReviewedAt: null } },
    { cardId: 'overdue-3d', sm2: { dueDate: '2026-12-11', lastReviewedAt: '2026-12-01T00:00:00Z' } },
  ], '2026-12-14')
  assert.deepEqual(sorted.map((c) => c.cardId), ['overdue-3d', 'new-card', 'today-old'])
})
