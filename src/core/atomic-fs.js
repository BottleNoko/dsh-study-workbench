import { createHash, randomBytes } from 'node:crypto'
import { lstatSync } from 'node:fs'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { WorkbenchError } from './workspace.js'

/** 进程内按文件路径串行化队列（配合跨进程目录锁双重保护） */
const inProcessLocks = new Map()

const LOCK_TIMEOUT_MS = 10_000
const STALE_LOCK_MS = 30_000
const RETRY_DELAY_MS = 25

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return err && err.code === 'EPERM'
  }
}

async function acquireCrossProcessLock(targetPath) {
  const dir = dirname(targetPath)
  await mkdir(dir, { recursive: true })
  const hash = createHash('sha256').update(resolve(targetPath)).digest('hex').slice(0, 12)
  const lockDir = join(dir, `.zw-lock-${hash}`)
  const ownerFile = join(lockDir, 'owner.json')
  const token = `${process.pid}-${Date.now()}-${randomBytes(4).toString('hex')}`
  const deadline = Date.now() + LOCK_TIMEOUT_MS

  while (true) {
    try {
      await mkdir(lockDir, { mode: 0o700 })
      await writeFile(ownerFile, JSON.stringify({ pid: process.pid, token, createdAt: Date.now() }), {
        encoding: 'utf8',
        mode: 0o600,
      })
      return async () => {
        try {
          const raw = await readFile(ownerFile, 'utf8').catch(() => null)
          if (!raw || raw.includes(token)) {
            await rm(lockDir, { recursive: true, force: true })
          }
        } catch {
          // best effort
        }
      }
    } catch (err) {
      if (!err || err.code !== 'EEXIST') throw err

      // 检查是否过期或持锁进程已异常退出
      try {
        const raw = await readFile(ownerFile, 'utf8').catch(() => null)
        let stale = false
        if (raw) {
          const info = JSON.parse(raw)
          const age = Date.now() - Number(info.createdAt || 0)
          if (age > STALE_LOCK_MS || (info.pid && !isProcessAlive(info.pid))) {
            stale = true
          }
        } else {
          const st = await stat(lockDir).catch(() => null)
          if (st && Date.now() - st.mtimeMs > STALE_LOCK_MS) {
            stale = true
          }
        }
        if (stale) {
          await rm(lockDir, { recursive: true, force: true }).catch(() => {})
          continue
        }
      } catch {
        // ignore parse/stat race
      }

      if (Date.now() >= deadline) {
        throw new WorkbenchError('LOCK_TIMEOUT', `获取文件写锁超时: ${targetPath}`, 409)
      }
      await sleep(RETRY_DELAY_MS)
    }
  }
}

export function withFileLock(filePath, fn) {
  const key = resolve(filePath)
  const prev = inProcessLocks.get(key) || Promise.resolve()
  const run = async () => {
    const release = await acquireCrossProcessLock(key)
    try {
      return await fn()
    } finally {
      await release()
    }
  }
  const next = prev.then(run, run)
  const tail = next
    .then(
      () => {},
      () => {},
    )
    .finally(() => {
      if (inProcessLocks.get(key) === tail) {
        inProcessLocks.delete(key)
      }
    })
  inProcessLocks.set(key, tail)
  return next
}

function assertNotSymlinkBeforeWrite(filePath) {
  try {
    const lst = lstatSync(filePath)
    if (lst.isSymbolicLink()) {
      throw new WorkbenchError('SYMLINK_REJECTED', `拒绝覆盖符号链接: ${filePath}`, 400)
    }
    if (!lst.isFile()) {
      throw new WorkbenchError('INVALID_TARGET_TYPE', `目标不是普通文件: ${filePath}`, 400)
    }
  } catch (err) {
    if (err && err.code === 'ENOENT') return
    throw err
  }
}

/**
 * 原子写文件（跨进程锁 + lstat 复核 + 同目录临时文件 + rename）。
 */
export async function writeFileAtomic(filePath, content, encoding = 'utf8') {
  return withFileLock(filePath, async () => {
    const dir = dirname(filePath)
    await mkdir(dir, { recursive: true })
    assertNotSymlinkBeforeWrite(filePath)
    const tmpName = `.tmp-${process.pid}-${Date.now()}-${randomBytes(4).toString('hex')}`
    const tmpPath = join(dir, tmpName)
    try {
      await writeFile(tmpPath, content, { encoding, mode: 0o600 })
      assertNotSymlinkBeforeWrite(filePath)
      await rename(tmpPath, filePath)
    } catch (err) {
      await rm(tmpPath, { force: true }).catch(() => {})
      throw err
    }
  })
}

export async function writeJsonAtomic(filePath, data) {
  const serialized = `${JSON.stringify(data, null, 2)}\n`
  return writeFileAtomic(filePath, serialized, 'utf8')
}

export async function readJsonIfExists(filePath) {
  try {
    const raw = await readFile(filePath, 'utf8')
    return JSON.parse(raw)
  } catch (err) {
    if (err && err.code === 'ENOENT') return null
    throw err
  }
}

/**
 * 在跨进程写锁保护下执行完整的 读-改-原子写回 事务。
 */
export async function updateFileAtomic(filePath, updater, encoding = 'utf8') {
  return withFileLock(filePath, async () => {
    const dir = dirname(filePath)
    await mkdir(dir, { recursive: true })
    assertNotSymlinkBeforeWrite(filePath)

    let current = null
    try {
      current = await readFile(filePath, encoding)
    } catch (err) {
      if (!err || err.code !== 'ENOENT') throw err
    }

    const updated = await updater(current)
    const tmpName = `.tmp-${process.pid}-${Date.now()}-${randomBytes(4).toString('hex')}`
    const tmpPath = join(dir, tmpName)
    try {
      await writeFile(tmpPath, updated, { encoding, mode: 0o600 })
      assertNotSymlinkBeforeWrite(filePath)
      await rename(tmpPath, filePath)
    } catch (err) {
      await rm(tmpPath, { force: true }).catch(() => {})
      throw err
    }
    return updated
  })
}
