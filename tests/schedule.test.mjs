import assert from 'node:assert/strict'
import test from 'node:test'
import { initProfile, readProfile, updateDeadlines } from '../src/core/profile-store.js'
import { addDays, computeTodaySummary, computeWeekNo, diffDays } from '../src/core/schedule.js'
import { readState, recordFocusSession, setOvertimeMode, toggleBlockCheckin } from '../src/core/state-store.js'
import { WorkbenchError } from '../src/core/workspace.js'
import { createTempStudyDir } from './helpers/fixture.js'

test('date math and weekNo calculation match planStartDate', () => {
  assert.equal(diffDays('2026-12-14', '2027-04-10'), 117)
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2028-02-28', 1), '2028-02-29')
  // W1 starts 2026-10-20 (Tue) -> week 1 Monday is 2026-10-19
  assert.equal(computeWeekNo('2026-10-20', '2026-10-25'), 1)
  assert.equal(computeWeekNo('2026-10-20', '2026-10-26'), 2)
  assert.equal(computeWeekNo('2026-10-20', '2026-12-14'), 9)
})

test('profile init prevents overwrite without force and supports overtime/checkin/focus', async () => {
  const { dir, cleanup } = await createTempStudyDir()
  try {
    const profile = await initProfile(dir, { templateId: 'zhejiang-chinese-202704' })
    assert.equal(profile.courses.length, 3)

    await assert.rejects(
      () => initProfile(dir, { templateId: 'zhejiang-chinese-202704' }),
      (err) => err instanceof WorkbenchError && err.code === 'PROFILE_EXISTS',
    )

    await toggleBlockCheckin(dir, '2026-12-14', 'w1-en', true)
    await recordFocusSession(dir, '2026-12-14', { courseCode: '00538', mode: 'pomodoro', minutes: 25, note: '诗经' })

    const state1 = await readState(dir)
    const today1 = computeTodaySummary(profile, state1, '2026-12-14')
    assert.equal(today1.weekNo, 9)
    assert.equal(today1.weekdayCN, '周一')
    assert.equal(today1.doneCount, 1)
    assert.equal(today1.focusMinutes, 25)
    assert.equal(today1.overtimeMode, false)

    await setOvertimeMode(dir, '2026-12-14', true)
    const state2 = await readState(dir)
    const today2 = computeTodaySummary(profile, state2, '2026-12-14')
    assert.equal(today2.overtimeMode, true)
    assert.equal(today2.blocks.length, 2)
    assert.equal(today2.blocks[0].id, 'ot-vocab')

    await updateDeadlines(dir, [{ id: 'dl-1', title: '测试节点', category: 'exam', date: '2027-04-10', source: 'test', action: '' }])
    const reloaded = await readProfile(dir)
    assert.equal(reloaded.deadlines.length, 1)
  } finally {
    await cleanup()
  }
})
