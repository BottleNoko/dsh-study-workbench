#!/usr/bin/env node
import { buildOverviewData } from '../src/api/routes.js'
import { createCard } from '../src/core/cards-store.js'
import { createMistake } from '../src/core/mistakes-store.js'
import { readProfile } from '../src/core/profile-store.js'
import { assertStrictDate, formatLocalDate } from '../src/core/schedule.js'
import { applyCheckinTransaction } from '../src/core/state-store.js'
import { resolveWorkspaceRoot, WorkbenchError } from '../src/core/workspace.js'

const VALUE_FLAGS = new Set(['root', 'date', 'json', 'block', 'done', 'minutes', 'course', 'mode', 'note'])

function parseArgs(argv) {
  const [command, ...rest] = argv
  const flags = {}
  for (let i = 0; i < rest.length; i += 1) {
    const token = rest[i]
    if (token.startsWith('--')) {
      const key = token.slice(2)
      const next = rest[i + 1]
      if (VALUE_FLAGS.has(key)) {
        if (next === undefined || next.startsWith('--')) {
          throw new WorkbenchError('INVALID_INPUT', `参数 --${key} 缺少取值`, 400)
        }
        flags[key] = next
        i += 1
      } else {
        flags[key] = true
      }
    }
  }
  return { command, flags }
}

function parseJsonFlag(raw) {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new WorkbenchError('INVALID_INPUT', '请通过 --json 提供 JSON 参数', 400)
  }
  try {
    return JSON.parse(raw)
  } catch {
    throw new WorkbenchError('INVALID_JSON', '无法解析 --json 参数', 400)
  }
}

async function main() {
  const { command, flags } = parseArgs(process.argv.slice(2))
  if (!command || command === '--help' || command === '-h') {
    console.log(
      JSON.stringify(
        {
          ok: true,
          usage: [
            'zikao-cli overview [--root <dir>] [--date YYYY-MM-DD]',
            'zikao-cli add-mistake [--root <dir>] --json \'{"course":"00037 美学","questionType":"单选","topic":"...","originalQuestion":"...","myAnswer":"...","standardAnswer":"...","reason":"..."}\'',
            'zikao-cli add-card [--root <dir>] --json \'{"courseCode":"00037","tag":"绪论","question":"...","answer":"..."}\'',
            'zikao-cli checkin [--root <dir>] --block <blockId> [--done true|false] [--minutes <n>] [--course <code>]',
          ],
        },
        null,
        2,
      ),
    )
    return
  }

  // 显式指定 --root 时绝不回退到环境变量或自动发现（解决 P1-10）
  const root = resolveWorkspaceRoot(null, Object.hasOwn(flags, 'root') ? { root: flags.root } : {})

  if (command === 'overview') {
    const dateStr = flags.date !== undefined ? assertStrictDate(flags.date, 'date') : formatLocalDate()
    const data = await buildOverviewData(root, dateStr)
    console.log(JSON.stringify({ ok: true, data }, null, 2))
    return
  }

  if (command === 'add-mistake') {
    const profile = await readProfile(root)
    if (!profile) throw new WorkbenchError('PROFILE_NOT_INITIALIZED', '尚未初始化 study-profile.json', 404)
    const input = parseJsonFlag(flags.json)
    const mistake = await createMistake(root, profile, input)
    console.log(JSON.stringify({ ok: true, data: { mistake } }, null, 2))
    return
  }

  if (command === 'add-card') {
    const profile = await readProfile(root)
    if (!profile) throw new WorkbenchError('PROFILE_NOT_INITIALIZED', '尚未初始化 study-profile.json', 404)
    const input = parseJsonFlag(flags.json)
    const card = await createCard(root, profile, input)
    console.log(JSON.stringify({ ok: true, data: { card } }, null, 2))
    return
  }

  if (command === 'checkin') {
    const dateStr = flags.date !== undefined ? assertStrictDate(flags.date, 'date') : formatLocalDate()
    let done
    if (flags.block !== undefined) {
      if (flags.done === undefined || flags.done === 'true') done = true
      else if (flags.done === 'false') done = false
      else throw new WorkbenchError('INVALID_INPUT', '--done 仅支持 true 或 false', 400)
    }

    let focus
    if (flags.minutes !== undefined) {
      if (!/^\d+$/.test(flags.minutes)) {
        throw new WorkbenchError('INVALID_INPUT', '--minutes 必须为正整数', 400)
      }
      focus = {
        courseCode: flags.course || 'GENERAL',
        mode: flags.mode || 'pomodoro',
        minutes: Number(flags.minutes),
        note: flags.note || '',
      }
    }

    const out = await applyCheckinTransaction(root, dateStr, {
      blockId: flags.block,
      done,
      focus,
    })
    console.log(JSON.stringify({ ok: true, data: out }, null, 2))
    return
  }

  throw new WorkbenchError('UNKNOWN_COMMAND', `未知命令: ${command}`, 400)
}

main().catch((err) => {
  const payload =
    err instanceof WorkbenchError
      ? { ok: false, error: { code: err.code, message: err.message } }
      : { ok: false, error: { code: 'INTERNAL_ERROR', message: err?.message || String(err) } }
  console.error(JSON.stringify(payload, null, 2))
  process.exitCode = 1
})
