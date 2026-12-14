import { WorkbenchError } from './workspace.js'

const ACTIONS = new Set(['teach_today', 'quiz_today', 'review_mistakes', 'weekly_retro', 'variant_question', 'split_to_cards'])

function pickTargetCourse(profile, today, courseCode) {
  if (courseCode) {
    const found = (profile.courses || []).find((c) => c.code === courseCode)
    if (found) return found
  }
  const mainBlock = (today?.blocks || []).find((b) => b.kind === 'main' && b.courseCode && b.courseCode !== 'ALL')
  if (mainBlock) {
    const found = (profile.courses || []).find((c) => c.code === mainBlock.courseCode)
    if (found) return found
  }
  return profile.courses?.[0] || { code: 'COURSE', name: '当前科目' }
}

/**
 * 生成可直接发送给 DSH 自考助教的标准化指令。
 */
export function buildAssistantPrompt({
  action,
  profile,
  today,
  dueCount = 0,
  pendingMistakes = [],
  courseCode = '',
  mistake = null,
  sourceText = '',
}) {
  if (!ACTIONS.has(action)) {
    throw new WorkbenchError('INVALID_ACTION', `不支持的指令类型: ${action}`, 400)
  }

  const course = pickTargetCourse(profile, today, courseCode)
  const header = `【自考工作台上下文】${today.date}（${today.weekdayCN} / W${today.weekNo}），距「${profile.examTarget.label}」还有 ${today.daysToExam} 天；今日已专注 ${today.focusMinutes} 分钟，到期背诵卡 ${dueCount} 张，待复盘错题 ${pendingMistakes.length} 道。`

  if (action === 'variant_question') {
    if (!mistake) {
      throw new WorkbenchError('INVALID_INPUT', '生成变式题需要指定错题对象', 400)
    }
    return [
      header,
      `请针对我下面这道历史错题，帮我出 **2 道同类变式题**（同考点或同易混维度，换题干角度/换干扰项，避免我只是死记原题选项）：`,
      `- 课程与题型：${mistake.course} · ${mistake.questionType}`,
      `- 考点：${mistake.topic}`,
      mistake.originalQuestion ? `- 原始题目：\n${mistake.originalQuestion}` : '',
      `- 我上次的错答：${mistake.myAnswer}`,
      `- 正确采分点：${mistake.standardAnswer}`,
      `- 上次失分原因：${mistake.reason}`,
      '要求：先只出 2 道变式题，不要给答案；等我作答后，再逐条按采分点批改。',
    ].filter(Boolean).join('\n')
  }

  if (action === 'split_to_cards') {
    const cleanSource = String(sourceText || '').trim()
    if (!cleanSource || cleanSource.length > 20000) {
      throw new WorkbenchError('INVALID_INPUT', '请粘贴 1..20000 字的教材或考纲原文', 400)
    }
    return [
      `请把下面这段「${course.code} ${course.name}」的教材/考纲内容，拆成 **一卡只问 1 个具体知识点** 的原子背诵卡（每张答案 1~2 句带采分关键词，绝不把 3 个考点塞进同一张卡）：`,
      '请严格按以下格式输出（方便我直接一键批量导入自考工作台）：',
      '```markdown',
      '## 章节或模块标签',
      'Q: 问题一句话（只问一个点）',
      'A: 简短直给的采分点答案',
      '```',
      '--- 原文如下 ---',
      cleanSource,
    ].join('\n')
  }

  if (action === 'teach_today') {
    return [
      header,
      `请作为我的自考助教，按「五段式」讲今天「${course.code} ${course.name}」的核心考点：`,
      '1. 考纲定位（必考/理解/了解 + 章节）；',
      '2. 一句话框架；',
      '3. 教材口径展开要点（给采分关键词）；',
      '4. 真题常见考法与给分点；',
      '5. 易混点/常见坑。',
      '讲完后请把它拆成 2~3 张「一卡只问 1 个知识点」的原子背诵卡，并用 zikao-workbench CLI（add-card）写入背诵卡。',
    ].join('\n')
  }

  if (action === 'quiz_today') {
    return [
      header,
      `请按自考真实题型，针对「${course.code} ${course.name}」当前进度出 3 道题（例如 2 道单选/多选 + 1 道名词解释或简答）：`,
      '- 一次只出题，先不要给答案，等我作答；',
      '- 我作答后，请严格按「采分点」逐条批改并指出漏答/错答点；',
      '- 若我有错题，请调用 zikao-workbench CLI（add-mistake）帮我写入错题本（务必把完整原始题目与选项写入 originalQuestion 字段），并把易错考点拆成原子单卡（add-card）。',
    ].join('\n')
  }

  if (action === 'review_mistakes') {
    const sample = pendingMistakes.slice(0, 5)
    const listText = sample.length > 0
      ? sample.map((m, idx) => `${idx + 1}. [${m.course} / ${m.questionType}] ${m.topic}（上次失分：${m.reason}）`).join('\n')
      : '（当前暂无待复盘错题，请从近期重点章节挑 3 道高频易错题抽测我）'
    return [
      header,
      '请带我进行错题回炉抽测，逐题发问、等我口述/默写后再按采分点批改：',
      listText,
      '每答对一题请提醒我在工作台标记为「已掌握」；仍漏采分点的请帮我拆成单考点背诵卡。',
    ].join('\n')
  }

  // weekly_retro
  return [
    header,
    `本周（W${today.weekNo}）已完成专注 ${today.weekFocusMinutes} 分钟，活跃学习 ${today.weekActiveDays} 天，当前待复盘错题 ${pendingMistakes.length} 道。`,
    '请帮我做本周日复盘，输出三部分：',
    '1. 本周计划完成度与主要偏差原因（不写空泛鼓励）；',
    '2. 高频失分原因归类（按错题本统计）；',
    '3. 下周 3 条具体、可执行的调整动作（每条写成带时间/量化标准的一句话）。',
  ].join('\n')
}
