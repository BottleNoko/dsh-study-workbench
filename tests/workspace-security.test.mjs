import assert from 'node:assert/strict'
import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { updateFileAtomic, writeJsonAtomic } from '../src/core/atomic-fs.js'
import { resolveSafePath, WorkbenchError } from '../src/core/workspace.js'
import { createTempStudyDir } from './helpers/fixture.js'

test('resolveSafePath blocks parent traversal and absolute paths', async () => {
  const { dir, cleanup } = await createTempStudyDir()
  try {
    assert.throws(() => resolveSafePath(dir, '../escape.txt'), WorkbenchError)
    assert.throws(() => resolveSafePath(dir, '/etc/passwd'), WorkbenchError)
    assert.throws(() => resolveSafePath(dir, 'a/../../outside.md'), WorkbenchError)
    const okPath = resolveSafePath(dir, '.workbench/study-profile.json')
    assert.ok(okPath.endsWith(join('.workbench', 'study-profile.json')))
  } finally {
    await cleanup()
  }
})

test('resolveSafePath blocks symlink escape outside root', async () => {
  const { dir, cleanup } = await createTempStudyDir('zikao-root-')
  const outside = await createTempStudyDir('zikao-out-')
  try {
    await writeFile(join(outside.dir, 'secret.txt'), 'secret', 'utf8')
    await mkdir(join(dir, 'notes'), { recursive: true })
    await symlink(outside.dir, join(dir, 'notes', 'escape-link'))
    assert.throws(
      () => resolveSafePath(dir, 'notes/escape-link/secret.txt'),
      (err) => err instanceof WorkbenchError && (err.code === 'SYMLINK_REJECTED' || err.code === 'SYMLINK_ESCAPE'),
    )
  } finally {
    await cleanup()
    await outside.cleanup()
  }
})

test('atomic write and serialized lock preserve concurrent updates', async () => {
  const { dir, cleanup } = await createTempStudyDir()
  try {
    const filePath = resolveSafePath(dir, '.workbench/counter.json')
    await writeJsonAtomic(filePath, { count: 0 })

    await Promise.all(
      Array.from({ length: 15 }, () =>
        updateFileAtomic(filePath, (raw) => {
          const data = JSON.parse(raw)
          data.count += 1
          return JSON.stringify(data)
        }),
      ),
    )

    const finalData = JSON.parse(await readFile(filePath, 'utf8'))
    assert.equal(finalData.count, 15)
  } finally {
    await cleanup()
  }
})
