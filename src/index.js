import { buildOverviewData, registerWorkbenchRoutes } from './api/routes.js'
import { createCard } from './core/cards-store.js'
import { createMistake } from './core/mistakes-store.js'
import { requireProfile } from './core/profile-store.js'
import { resolveWorkspaceRoot } from './core/workspace.js'

export const name = 'study-workbench'
export const inject = ['connection']

function registerOptionalTools(ctx, resolveRoot) {
  const tools = typeof ctx.get === 'function' ? ctx.get('tools') : null
  if (!tools || typeof tools.register !== 'function') return () => {}

  const disposers = []
  const safeRegister = (def) => {
    try {
      const dispose = tools.register(def)
      if (typeof dispose === 'function') disposers.push(dispose)
    } catch {
      // 宿主版本不支持该工具协议时静默降级为 HTTP API + CLI
    }
  }

  safeRegister({
    name: 'study_get_overview',
    description: '读取学习工作台今日任务、周次、到期背诵卡与待复盘错题概览。',
    execute: async () => buildOverviewData(resolveRoot()),
  })

  safeRegister({
    name: 'study_add_mistake',
    description: '将批改后的错题结构化追加写入错题本.md。',
    execute: async (input) => {
      const root = resolveRoot()
      const profile = await requireProfile(root)
      return createMistake(root, profile, input)
    },
  })

  safeRegister({
    name: 'study_add_card',
    description: '新增一张单考点原子背诵卡并同步写入对应科目的背诵卡.md。',
    execute: async (input) => {
      const root = resolveRoot()
      const profile = await requireProfile(root)
      return createCard(root, profile, input)
    },
  })

  return () => {
    for (const dispose of disposers) {
      try {
        dispose()
      } catch {
        // ignore
      }
    }
  }
}

export function apply(ctx, config = {}) {
  const resolveRoot = () => resolveWorkspaceRoot(ctx, config)

  ctx.effect(() => {
    return registerWorkbenchRoutes(ctx, resolveRoot)
  }, 'study-workbench: routes')

  ctx.effect(() => {
    return registerOptionalTools(ctx, resolveRoot)
  }, 'study-workbench: optional tools')
}
