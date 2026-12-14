import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { initProfile } from '../src/core/profile-store.js'
import { createTempStudyDir } from './helpers/fixture.js'

const execFileAsync = promisify(execFile)
const CLI_PATH = join(process.cwd(), 'bin', 'study-cli.mjs')

async function runCli(args) {
  const { stdout } = await execFileAsync(process.execPath, [CLI_PATH, ...args])
  return JSON.parse(stdout)
}

test('zikao-cli overview, add-card, add-mistake and checkin end-to-end', async () => {
  const { dir, cleanup } = await createTempStudyDir()
  try {
    await initProfile(dir, { templateId: 'zhejiang-chinese-202704' })

    const addCard = await runCli([
      'add-card',
      '--root',
      dir,
      '--json',
      JSON.stringify({ courseCode: '00037', tag: 'CLI测试', question: '美学研究对象？', answer: '审美活动' }),
    ])
    assert.equal(addCard.ok, true)
    assert.ok(addCard.data.card.cardId)

    const addMistake = await runCli([
      'add-mistake',
      '--root',
      dir,
      '--json',
      JSON.stringify({
        date: '2026-12-14',
        course: '00037 美学',
        questionType: '单选',
        topic: '美学之父',
        myAnswer: '康德',
        standardAnswer: '鲍姆嘉通',
        reason: '人物混淆',
      }),
    ])
    assert.equal(addMistake.ok, true)

    const checkin = await runCli(['checkin', '--root', dir, '--date', '2026-12-14', '--block', 'w1-en', '--minutes', '25', '--course', '00037'])
    assert.equal(checkin.ok, true)
    assert.equal(checkin.data.focus.focusMinutes, 25)

    const overview = await runCli(['overview', '--root', dir, '--date', '2026-12-14'])
    assert.equal(overview.ok, true)
    assert.equal(overview.data.reviewSummary.cardsTotal, 1)
    assert.equal(overview.data.mistakesSummary.total, 1)
    assert.equal(overview.data.today.focusMinutes, 25)
  } finally {
    await cleanup()
  }
})
