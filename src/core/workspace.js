import { existsSync, lstatSync, realpathSync, statSync } from 'node:fs'
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path'

export class WorkbenchError extends Error {
  constructor(code, message, status = 400, details = undefined) {
    super(message)
    this.name = 'WorkbenchError'
    this.code = code
    this.status = status
    this.details = details
  }
}

const PROTECTED_TOP_DIRS = new Set(['.workbench', 'tools', '00-计划', '.git', 'node_modules', '.obsidian'])

/**
 * 校验并解析位于 root 内部的安全路径：
 * - 阻止 `..` 路径穿越、空字节与绝对路径注入
 * - 使用 lstat 逐段检查，拒绝任何符号链接（含悬空链接与内部文件链接，防止 rename 破坏链接或越界逃逸）
 */
export function resolveSafePath(root, relPath, options = {}) {
  const rejectSymlinks = options.rejectSymlinks !== false
  if (typeof root !== 'string' || root.trim() === '') {
    throw new WorkbenchError('INVALID_ROOT', '工作区根目录无效', 400)
  }
  if (typeof relPath !== 'string' || relPath.trim() === '') {
    throw new WorkbenchError('INVALID_PATH', '目标路径不能为空', 400)
  }
  if (relPath.includes('\0') || isAbsolute(relPath)) {
    throw new WorkbenchError('PATH_TRAVERSAL', `拒绝非法路径: ${relPath}`, 400)
  }

  const resolvedRoot = resolve(root)
  const realRoot = existsSync(resolvedRoot) ? realpathSync(resolvedRoot) : resolvedRoot
  const target = resolve(realRoot, relPath)
  const rel = relative(realRoot, target)

  if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new WorkbenchError('PATH_TRAVERSAL', `路径越界: ${relPath}`, 400)
  }

  // 逐段 lstat 检查，拦截所有中间目录及最终目标的符号链接（包括悬空链接）
  const segments = rel.split(sep).filter(Boolean)
  let cur = realRoot
  for (const seg of segments) {
    cur = join(cur, seg)
    let lst = null
    try {
      lst = lstatSync(cur)
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        break
      }
      throw err
    }
    if (lst.isSymbolicLink()) {
      if (rejectSymlinks) {
        throw new WorkbenchError('SYMLINK_REJECTED', `拒绝操作符号链接路径: ${relPath}`, 400)
      }
      const realCur = existsSync(cur) ? realpathSync(cur) : null
      if (!realCur) {
        throw new WorkbenchError('SYMLINK_ESCAPE', `检测到悬空符号链接: ${relPath}`, 400)
      }
      const curRel = relative(realRoot, realCur)
      if (curRel === '..' || curRel.startsWith(`..${sep}`) || isAbsolute(curRel)) {
        throw new WorkbenchError('SYMLINK_ESCAPE', `检测到符号链接越界: ${relPath}`, 400)
      }
    }
  }

  return target
}

/**
 * 严格校验业务 Markdown 目标路径（背诵卡.md / 错题本.md）：
 * - 必须是 .md 扩展名
 * - 禁止指向 .workbench/、tools/、00-计划/、.git/、node_modules/ 等受保护目录
 * - 若目标已存在，必须为普通文件（非目录、非符号链接）
 */
export function assertSafeMarkdownTarget(root, relPath, label = 'Markdown 文件') {
  if (typeof relPath !== 'string' || !relPath.trim()) {
    throw new WorkbenchError('INVALID_PATH', `${label}路径不能为空`, 400)
  }
  const target = resolveSafePath(root, relPath, { rejectSymlinks: true })
  if (extname(target).toLowerCase() !== '.md') {
    throw new WorkbenchError('INVALID_TARGET_TYPE', `${label}必须为 .md 文件: ${relPath}`, 400)
  }

  const realRoot = existsSync(resolve(root)) ? realpathSync(resolve(root)) : resolve(root)
  const rel = relative(realRoot, target)
  const topDir = rel.split(sep)[0]
  if (PROTECTED_TOP_DIRS.has(topDir) || PROTECTED_TOP_DIRS.has(topDir.toLowerCase())) {
    throw new WorkbenchError('PROTECTED_TARGET', `禁止将${label}指向受保护目录 ${topDir}: ${relPath}`, 400)
  }

  try {
    const lst = lstatSync(target)
    if (lst.isSymbolicLink() || !lst.isFile()) {
      throw new WorkbenchError('INVALID_TARGET_TYPE', `${label}必须为普通文件: ${relPath}`, 400)
    }
  } catch (err) {
    if (!err || err.code !== 'ENOENT') {
      if (err instanceof WorkbenchError) throw err
      throw new WorkbenchError('INVALID_TARGET_TYPE', `无法校验目标文件 ${relPath}: ${err.message}`, 400)
    }
  }

  return target
}

/**
 * 校验学习区子目录路径（如课程 notesDir）：位于工作区内、非符号链接、非受保护目录。
 */
export function assertSafeStudyDir(root, relPath, label = '学习目录') {
  if (typeof relPath !== 'string' || !relPath.trim()) {
    throw new WorkbenchError('INVALID_PATH', `${label}路径不能为空`, 400)
  }
  const target = resolveSafePath(root, relPath, { rejectSymlinks: true })
  const realRoot = existsSync(resolve(root)) ? realpathSync(resolve(root)) : resolve(root)
  const rel = relative(realRoot, target)
  const topDir = rel.split(sep)[0]
  if (PROTECTED_TOP_DIRS.has(topDir) || PROTECTED_TOP_DIRS.has(topDir.toLowerCase())) {
    throw new WorkbenchError('PROTECTED_TARGET', `禁止将${label}指向受保护目录 ${topDir}: ${relPath}`, 400)
  }
  return target
}

/**
 * 按优先级定位学习区根目录：
 * 1. 显式传入的 config.root（若已显式指定但无效，直接报错，绝不静默回退到其他工作区）
 * 2. 环境变量 STUDY_WORKBENCH_ROOT（兼容旧名 ZIKAO_WORKBENCH_ROOT；若已设置但无效，直接报错）
 * 3. DSH 已注册工作区（兼容 workspaceRegistry / workspace / workspaces）
 */
export function resolveWorkspaceRoot(ctx, config = {}) {
  if (config && Object.prototype.hasOwnProperty.call(config, 'root') && config.root !== undefined && config.root !== '') {
    if (typeof config.root !== 'string' || !config.root.trim()) {
      throw new WorkbenchError('INVALID_ROOT', '显式指定的根目录无效', 400)
    }
    const abs = resolve(config.root.trim())
    if (!existsSync(abs) || !isDirectory(abs)) {
      throw new WorkbenchError('WORKSPACE_NOT_FOUND', `显式指定的学习区目录不存在: ${config.root}`, 404)
    }
    return realpathSync(abs)
  }

  const envName =
    process.env.STUDY_WORKBENCH_ROOT !== undefined && process.env.STUDY_WORKBENCH_ROOT !== ''
      ? 'STUDY_WORKBENCH_ROOT'
      : process.env.ZIKAO_WORKBENCH_ROOT !== undefined && process.env.ZIKAO_WORKBENCH_ROOT !== ''
        ? 'ZIKAO_WORKBENCH_ROOT'
        : null
  if (envName) {
    const rawEnv = process.env[envName]
    const trimmed = rawEnv.trim()
    if (!trimmed) {
      throw new WorkbenchError('INVALID_ROOT', `环境变量 ${envName} 不能为空白字符串`, 400)
    }
    const abs = resolve(trimmed)
    if (!existsSync(abs) || !isDirectory(abs)) {
      throw new WorkbenchError('WORKSPACE_NOT_FOUND', `环境变量 ${envName} 指向的目录不存在: ${rawEnv}`, 404)
    }
    return realpathSync(abs)
  }

  const discovered = discoverFromContext(ctx)
  if (discovered.length > 0) {
    return discovered[0]
  }

  throw new WorkbenchError(
    'WORKSPACE_NOT_FOUND',
    '未定位到学习区根目录。请在插件配置中设置 config.root 或环境变量 STUDY_WORKBENCH_ROOT。',
    404,
  )
}

function isDirectory(p) {
  try {
    return statSync(p).isDirectory()
  } catch {
    return false
  }
}

export function discoverFromContext(ctx) {
  if (!ctx || typeof ctx.get !== 'function') return []
  const service = ctx.get('workspaceRegistry') || ctx.get('workspace') || ctx.get('workspaces')
  if (!service) return []

  let list = []
  try {
    if (typeof service.list === 'function') {
      const res = service.list()
      if (Array.isArray(res)) list = res
    } else if (Array.isArray(service.items)) {
      list = service.items
    } else if (typeof service.values === 'function') {
      list = Array.from(service.values())
    }
  } catch {
    return []
  }

  const withProfile = []
  const withNotes = []
  for (const item of list) {
    const dir = typeof item === 'string' ? item : item?.path || item?.root || item?.cwd || item?.dir
    if (typeof dir !== 'string' || !existsSync(dir) || !isDirectory(dir)) continue
    const abs = realpathSync(dir)
    if (existsSync(join(abs, '.workbench', 'study-profile.json'))) {
      withProfile.push(abs)
    } else if (existsSync(join(abs, '02-课程笔记'))) {
      withNotes.push(abs)
    }
  }
  withProfile.sort()
  withNotes.sort()
  return [...withProfile, ...withNotes]
}
