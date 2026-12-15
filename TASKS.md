# DSH 自考工作台（`@local/zikao-workbench`）— 开发任务清单（`TASKS.md`）

本清单拆解自 `SPEC.md`，供执行工程师按 Milestone 顺序推进。每完成一项，立即将 `[ ]` 更新为 `[x]` 并运行对应测试验证。全部完成后保持工作区改动未提交状态，交由独立审计员审查并产出 `REVIEW.md`。

---

## 求索 · DSH Study Workbench 下一阶段计划（2026-12-15）

**先做 M31，核验新用户能否独立完成第一次学习。** 现有代码已包含模板定制、三步引导、首次成果卡和微课转测验。先找出实际卡点，再决定补哪些功能。M1–M30 保留为历史记录。

当前基线为 `main@240d70a`，包版本为 `2.0.0`。以下均为待办，版本号为建议值，未排定发布日期。新需求由 GPT 与 Owner 确认后补入 [SPEC.md](./SPEC.md)，再交 Gemini 实现。独立审查结果记入 [REVIEW.md](./REVIEW.md)。

| 顺序 | 阶段 | 主要负责 | 进入下一步的依据 |
| --- | --- | --- | --- |
| 现在 | M31 · 核验现有版本 | Codex 独立审查，Owner 试用 | 已区分可复现缺陷、体验建议和已满足的需求 |
| 随后 | M32 · 首次学习体验（候选 v2.0.1） | Gemini 修复，Codex 复测，GPT 验收 | 新用户能走完一轮学习，老用户能继续原有进度 |
| 再做 | M33 · 今日建议与继续学习（候选 v2.1.0） | GPT 定规则，Gemini 实现，Codex 验证 | 用户能看懂推荐原因，一键回到正确的学习位置 |
| 根据反馈决定 | M34 · 次日计划调整（候选 v2.2.0） | GPT 与 Owner 评估 | 有真实案例说明固定计划不适用，再决定是否开发 |

### M31 · 先验证，记录卡在哪一步

- [x] **M31.1 核对审查范围。** 以最近一次审查记录所在提交 `5e42ae7` 为起点，检查到 `240d70a` 的累计差异，重点看 `f619d25..240d70a`。核对插件更名后的 API、CLI、工作区路径和旧配置兼容性，单列规格文档中的旧名称。
- [x] **M31.2 走完首次学习。** 在空白测试学习区选择模板、修改科目，不上传资料，输入知识点、完成一节微课、做一次小测、返回首页。记录每步入口、引导勾选和成果数字，刷新后核对进度。另测只制作并复习卡片时，第一步是否一直未完成。
- [x] **M31.3 验证异常和回访。** 用测试夹具分别模拟 AI 未配置、请求失败、已有学习记录、隐藏引导后重开及切换学习区。检查输入能否保留、是否有可执行的下一步、引导状态是否串区。
- [x] **M31.4 形成结论。** 在隔离环境运行 `npm run check` 和 `npm test`，记录实际结果。将问题按 P0/P1/P2 写入审查报告，附复现步骤、预期、实际结果和未验证项。只把确认需要修改的内容转入 M32。

### M32 · 修复首次学习中的阻碍

- [x] **M32.1 确认修复清单。** 优先处理 P0/P1，再按试用反馈检查七个模块的空白页入口、AI 失败提示和首次成果卡。已通过的功能保留，缺少覆盖的场景补回归测试。
- [x] **M32.2 复测并验收。** 重走 M31 的首次学习和回访流程，核对成果数字与实际学习记录一致。记录仍需口头指导的步骤。若没有需要修复的问题，可跳过补丁版本，直接评估 M33。

### M33 · 让回访用户知道今天做什么

- [ ] **M33.1 继续上次学习。** 先支持恢复到上次未完成的微课小节。重启后位置正确，已完成或已删除的课程不出现失效入口，切换学习区后不显示其他区的记录。
- [ ] **M33.2 今日学习建议。** 复用到期卡、待复盘错题、未完成微课和可用时长，先用本地规则推荐一项最值得做的任务，说明原因和预计耗时。无 AI 也能使用，无记录时给出起步入口，完成后更新建议。
- [ ] **M33.3 验证推荐。** 覆盖空白学习区、任务过多、加班日和今日任务已完成四种情况。推荐不得改写原课表或复习算法的到期时间。

### M34 · 先验证是否需要动态计划

- [ ] **M34.1 收集实际偏差。** 对照计划与完成情况，记录未完成原因。区分时间不足、知识点未掌握和临时中断，再判断调整次日计划能否解决问题。
- [ ] **M34.2 按需设计。** 若决定推进，先展示次日调整前后差异和理由。用户确认后才应用，支持撤销。拒绝建议或保存失败时原计划保持不变。

**暂缓项**　离线演示空间等到确认新用户确实因缺少资料或模型而无法体验时再评估。个性化长期备考路径等到今日建议有实际使用反馈后再规划。

**共同验收要求**　所有读写测试只使用临时目录或测试夹具，禁止写入真实学习区。开发改动在独立审查结束前保持未提交。P0/P1 全部清零、单元与集成测试及语法检查通过后，按 [AGENTS.md](./AGENTS.md) 提请 Owner 确认提交。此计划不授权发布或部署。

---

## Milestone 1：工程脚手架、安全底层与配置化数据层

- [x] **M1.1 初始化插件包清单与 DSH 挂载配置**
  - 创建 `package.json`（`@local/zikao-workbench`，`type: module`，`exports` 与 `dsh` 字段符合 `SPEC.md` §3.1）、`cordis.patch.yml`、`icon.svg`、`locale/zh.json`、`locale/en.json`。
  - 创建自用预设模板 `templates/zhejiang-chinese-202704.profile.json`（覆盖 00037 美学 / 00538 古代文学史一 / 00541 语言学概论、每周课表、加班保底 30 分钟、铁律与时间窗）。
- [x] **M1.2 实现安全路径解析与原子文件写锁（`src/core/workspace.js`、`src/core/atomic-fs.js`）**
  - 实现工作区定位优先级（`config.root` → `ZIKAO_WORKBENCH_ROOT` → 自动扫描）与 `WORKSPACE_NOT_FOUND` 结构化错误。
  - 实现 `resolveSafePath(root, relPath)`：拦截 `..` 穿越、绝对路径注入与越界符号链接。
  - 实现 `writeFileAtomic`（临时文件 + `rename`）、`appendFileSafe` 与按路径串行化的进程内异步写锁队列。
- [x] **M1.3 实现配置与状态存储（`src/core/profile-store.js`、`src/core/state-store.js`、`src/core/schedule.js`）**
  - 实现 `study-profile.json` 的读取、Schema 校验、模板初始化（防误覆盖 `force` 保护）与时间窗更新。
  - 实现 `.workbench/state.json` 的读取与更新（加班保底模式开关、任务块打卡、专注计时会话记录）。
  - 实现 `schedule.js`：纯日期周次计算（`W1` 起算）、今日任务块生成（支持常规/加班保底双模式）、考试与时间窗倒计时计算、本周完成率统计。
- [x] **M1.4 编写 M1 自动化测试并通过**
  - 创建隔离测试夹具 `tests/helpers/fixture.js`（仅使用 `os.tmpdir()`）。
  - 编写并跑通 `tests/workspace-security.test.mjs` 与 `tests/schedule.test.mjs`。

---

## Milestone 2：内置 SM-2 卡片复习器与背诵卡 Markdown 兼容层

- [x] **M2.1 实现标准 SM-2 间隔重复算法（`src/core/sm2.js`）**
  - 实现纯函数 `reviewCard(prevState, quality, todayStr)`，严格遵守 `SPEC.md` §4.3 规则（`quality` 校验 `0..5`、`EF >= 1.3`、`quality < 3` 重置 `repetitions=0, intervalDays=1`、纯本地日期 `YYYY-MM-DD` 推进）。
  - 实现到期队列排序（逾期天数长优先 → 新卡 → 今日到期）。
- [x] **M2.2 实现 `背诵卡.md` 双向解析与 SM-2 状态合并（`src/core/cards-store.js`）**
  - 解析各科 `背诵卡.md` 的 `## 标签` + `Q:` + 多行 `A:` 格式，生成稳定确定性 `cardId`（按科目 + 归一化问题哈希）。
  - 合并 `.workbench/sm2-state.json`，支持查询到期队列、提交评分、新增卡片（去重校验后安全追加至对应 `背诵卡.md`，不存在时自动创建文件）。
- [x] **M2.3 编写 M2 自动化测试并通过**
  - 编写并跑通 `tests/sm2.test.mjs` 与 `tests/cards-store.test.mjs`（覆盖多行答案、重复问题去重、修改答案不丢 SM-2 进度、跨月/闰年日期推进）。

---

## Milestone 3：错题本兼容层与 AI 助教快捷指令生成器

- [x] **M3.1 实现 `错题本.md` 无损解析、安全追加与状态叠加（`src/core/mistakes-store.js`）**
  - 精准解析 8 列 Markdown 表格（跳过表头/分隔行/非表格段落，兼容真实学习区 `错题本.md` 中的空行与 `## 待做成背诵卡的题` 等混合内容）。
  - 实现 `createMistake`：对 `|` 与换行安全转义后追加表格行，绝不破坏文件既有非表格内容。
  - 实现 `.workbench/mistakes-meta.json` 状态流转（`pending` / `reviewing` / `mastered`）及 `convertMistakeToCard`（一键转入 `背诵卡.md` 并记录 `convertedCardId`）。
- [x] **M3.2 实现标准化助教指令生成器（`src/core/prompt-builder.js`）**
  - 根据当日周次、科目、到期错题与卡片统计，生成 `teach_today`（五段式讲考点）、`quiz_today`（按自考题型出 3 题并按采分点批改）、`review_mistakes`（错题回炉）、`weekly_retro`（周日复盘）四类可直接复制给 DSH 助教的指令。
- [x] **M3.3 编写 M3 自动化测试并通过**
  - 编写并跑通 `tests/mistakes-store.test.mjs`（重点验证混合 Markdown 文件追加写入后原非表格区块 100% 完整保留）。

---

## Milestone 4：DSH Host 插件入口、HTTP API 与 AI CLI 工具闭环

- [x] **M4.1 实现全套 Host HTTP 路由（`src/api/routes.js`）**
  - 实现 `SPEC.md` §5 定义的全部 14 个接口（`/api/zikao-workbench/*`），统一 `{ ok, data | error }` 响应格式与严格入参校验。
- [x] **M4.2 实现 DSH Host 插件入口（`src/index.js`）**
  - 导出 `inject = ['connection']` 与 `apply(ctx, config)`，通过 `ctx.connection.fetch.register` 注册路由并绑定 `ctx.effect` 卸载清理。
  - 探测可选宿主工具注册能力，不可用时安全降级不影响加载。
- [x] **M4.3 实现 AI 助教 CLI 工具（`bin/zikao-cli.mjs`）**
  - 实现 `overview`、`add-mistake`、`add-card`、`checkin` 子命令，支持 `--root` 与 `ZIKAO_WORKBENCH_ROOT`，返回标准 JSON 供 DSH Agent 调用。
- [x] **M4.4 编写 M4 集成测试并通过**
  - 编写并跑通 `tests/routes.test.mjs`（模拟 DSH `ctx.connection.fetch.register` 测试全链路 API 与异常错误码）与 `tests/cli.test.mjs`。

---

## Milestone 5：DSH Client 工作台 UI 面板（`src/client.js`）

- [x] **M5.1 实现 DSH Client 注册与 4 Tab 主框架**
  - 按 `window.__ModuleLoader__.load` + `require('react')` 编写零外部构建依赖的 `src/client.js`。
  - 注册 `main`（`key: 'zikao-workbench'`）与 `sidebar.panellist`（`id: 'zikao-workbench', order: 62`），不占用 `conversation.header.leading`。
  - 样式全部基于 `--dsw-alias-*` 主题变量与 `zw-` 前缀，含错误边界与未初始化一键引导页。
- [x] **M5.2 实现「今日驾驶舱」Tab**
  - 展示周次、今日科目、考试倒计时、加班保底开关、今日任务块勾选、内置番茄钟/正计时器（结束自动上报 `/today/focus`）、AI 助教快捷指令一键复制按钮组。
- [x] **M5.3 实现「卡片复习（SM-2）」Tab**
  - 科目筛选、到期计数、翻面抽背交互（显示答案 + 4 档 SM-2 评分按钮）、新增卡片表单。
- [x] **M5.4 实现「错题本」与「考期与配置」Tab**
  - 错题本：按科目/状态/关键词筛选、状态切换、一键转背诵卡、新增错题表单。
  - 考期与配置：科目统计卡、时间窗倒计时与增删维护表单、学习铁律与数据告警区。

---

## Milestone 6：全量验证、文档核对与独立审查准备

- [x] **M6.1 全量测试与语法检查**
  - 对所有 `.js` / `.mjs` 文件执行 `node --check` 零报错。
  - 运行 `node --test tests/*.test.mjs` 全量通过（19/19 通过，含审计回归专项测试）。
  - 使用真实学习区的**只读副本**（拷贝到临时目录）跑一遍端到端兼容性烟测，验证能正确读取真实 `背诵卡.md`（66 张）与 `错题本.md`（30 道）且零损坏。
- [x] **M6.2 验收自查清单核对**
  - [x] 未改动用户真实 `<your-study-workspace>` 下任何文件。
  - [x] 与旧版 `@local/study-dashboard` 路由前缀、面板 ID、CSS 前缀、槽位均完全隔离。
  - [x] 已完成 Codex CLI 独立审查产出 `REVIEW.md`，全部 5 个 P0 与 17 个 P1 均已修复并复测通过，工作区改动保持未提交状态等待用户确认 `git commit`。

---

# v1.2.0 开发任务清单（体验升级与木桶掌握度闭环）

> 依据 `SPEC.md` §9 拆解；按「偏好与风格底座 → 木桶掌握度 → 原生语音朗读 → 输入框状态小胶囊 → 全量测试与独立审查」顺序推进。

## Milestone 7：偏好设置持久化与助教风格切换

- [x] **M7.1 扩展状态存储偏好设置（`src/core/state-store.js`）**
  - 在 `state.json` 中支持 `preferences`（`tutorStyle`: `'direct' | 'socratic' | 'exam'`，默认 `'direct'`；预留 `quizWrongImportMode`: `'confirm' | 'auto'`，默认 `'confirm'`）。
  - 实现 `getPreferences(state)` 与 `updatePreferences(root, patch)`（严格类型与枚举校验、跨进程原子写入）。
- [x] **M7.2 实现助教风格注入（`src/core/prompt-builder.js`、`src/core/ai-runner.js`、`src/api/routes.js`）**
  - 在 `prompt-builder.js` 中定义 `TUTOR_STYLES`（直讲 / 引导 / 实战）与风格指令拼接函数，仅作用于教学/批改/复盘类提示词，不污染 `split_to_cards` 结构化格式。
  - 在 `routes.js` 新增 `PUT /api/zikao-workbench/preferences`，并在 `prompts/build` 与 `kb/ai-action`（`outline` / `quiz`）自动读取或接收 `tutorStyle`。
- [x] **M7.3 编写 M7 单元测试并通过**
  - 覆盖合法/非法偏好写入、默认兜底、三种风格指令生成及 `split_to_cards` 不被风格污染。

---

## Milestone 8：按「最弱考点」追踪掌握度（木桶原理）

- [x] **M8.1 实现纯函数木桶掌握度引擎（`src/core/mastery.js`）**
  - 实现 `computeCardMasteryScore(card, todayStr)`：区分未学新卡（返回 `null`）与已学卡，分别支持 FSRS（实时可提取性 `R(t, S)` + 遗忘惩罚）与 SM-2（连对/易度 + 逾期衰减 + 遗忘惩罚）。
  - 实现 `computeMasterySummary(profile, cards, todayStr)`：按 `courseCode + tag` 聚合「已学掌握度（木桶短板 `weakestScore`）」与「覆盖率 `coveragePct`」双指标，产出科目掌握度与全局 `weakestTopics` Top 5 排行。
- [x] **M8.2 接入 API 与定向刷卡筛选（`src/core/cards-store.js`、`src/api/routes.js`）**
  - `GET /overview` 返回 `preferences`、`masterySummary` 及 `coursesSummary[].mastery`。
  - `GET /cards/due` 新增 `?tag=` 筛选参数，支持从最弱考点一键跳转定向刷卡。
- [x] **M8.3 编写 M8 单元测试并通过**
  - 新增 `tests/mastery.test.mjs`，覆盖：未学新卡不拉低已学短板、FSRS 随时间衰减、SM-2 逾期衰减与 `lapses` 惩罚、空卡/全未学边界、Top N 短板排序及 `?tag=` 筛选。

---

## Milestone 9：前端交互升级（风格切换 + 木桶看板 + 原生语音朗读 + 输入框胶囊）

- [x] **M9.1 前端助教风格切换与木桶短板看板（`src/client.js`）**
  - 今日驾驶舱与考期配置区提供「直讲 / 引导 / 实战」一键切换胶囊（调用 `PUT /preferences` 并即时生效）。
  - 今日驾驶舱展示「木桶短板 Top 5 考点」卡片，考期配置展示各科「已学掌握度（短板）」与「覆盖率」双进度条；点击考点直达卡片复习并自动带入 `course + tag` 筛选。
  - 考期与配置预留「测验错题入库方式（确认后入库 / 自动入库）」偏好开关（标注 v1.3 模拟测验生效）。
- [x] **M9.2 实现卡片与知识库浏览器原生语音朗读（`src/client.js`）**
  - 实现零依赖 TTS 控制器：Markdown 清洗、按标点/段落切分（`<= 120` 字）防 Chromium 静默中断、中文语音优先、`localStorage` 记忆语速（`0.8x/1.0x/1.25x/1.5x`）。
  - 卡片复习接入「读题 / 读答案 / 自动听背模式（读题 → 停顿 3.5s → 自动翻面读答案）」；知识库接入「朗读 / 暂停继续 / 停止」。
  - 切换 Tab、换卡、换文档及组件卸载时强制 `speechSynthesis.cancel()`。
- [x] **M9.3 实现 DSH 输入框状态小胶囊（`src/api/routes.js`、`src/client.js`）**
  - 后端新增轻量接口 `GET /api/zikao-workbench/dock-summary`。
  - 前端防御性注册 `conversation.composer.dock` 槽位：展示到期卡数与连续打卡天数，通过 `window` 自定义事件 `zikao-workbench:updated` 与聚焦防抖实时同步，点击优先跳转工作台主面板（降级展开轻量浮层）。

---

## Milestone 10：v1.2.0 全量验证、沙盒实测与 Codex 独立审查

- [x] **M10.1 全量语法校验与自动化测试**
  - `npm run check && npm test` 100% 通过，且在 `tests/routes.test.mjs` 补充 `preferences`、`dock-summary`、`?tag=` 筛选与 `overview.masterySummary` 集成测试。
- [x] **M10.2 独立纯净 DSH 沙盒验证（`npm run sandbox`）**
  - 已在隔离端口 `3457` 实测通过（0 报错）：木桶短板 Top 5 + 一键定向刷卡（`考点：... ×`）、助教风格切换（直讲/引导/实战）+ 持久化、原生语音朗读控件与语速切换、考期配置双进度条与 v1.3 错题入库偏好开关；同时验证了 `ComposerDockCapsule` 组件本身（`/dock-summary` 200 OK + 点击直达工作台），并确认本机 DSH 版本尚未暴露 `conversation.composer.dock` 槽位（已保持防御性静默降级、不抢占任何 single 槽位）。
- [x] **M10.3 保持未提交状态交由 Codex CLI 独立审计并清零 P0/P1**
  - 已完成 Codex CLI 独立审计（产出 0 个 P0、9 个 P1、6 个 P2），全部 9 个 P1 与 6 个 P2 已修复并复测通过（34/34），工作区保持未提交状态等待沙盒实测后确认提交 `v1.2.0`。

---

# v1.3.0 开发任务清单（独立模拟测验模式 + 错题入库 + A4 仿真试卷打印）

> 依据 `SPEC.md` §10 拆解；按「核心引擎与判分 → HTTP API 与 A4 打印渲染 → 独立模拟测验 Tab UI → 全量测试、Codex 审计与沙盒实测」推进。

## Milestone 11：模拟测验核心引擎、混合判分与历史存储

- [x] **M11.1 实现模拟测验引擎（`src/core/quiz-engine.js`）**
  - 实现 `gradeObjectiveAnswer(type, userAnswer, standardAnswer)`（大小写/顺序/空格归一化确定性判分）。
  - 实现本地组卷 `generateLocalQuiz(root, profile, options)`：支持 `local_cards`（优先木桶短板/到期卡并携带 `sourceCardId`）与 `local_mistakes`（抽取待复盘错题）。
  - 实现 AI 组卷提示词构造与严格 JSON 校验解析 `buildAiQuizPrompts` / `parseAiQuizJson`（支持 `quick5` / `objective5` / `full8` 配比，覆盖 `ai_course` / `ai_weakest` / `ai_kb` / `ai_exam_mimic` 仿照真题卷出新题）。
  - 实现主观题 AI 批改提示词与 JSON 校验解析 `buildSubjectiveGradePrompt` / `parseSubjectiveGradeJson`。
  - 实现测验历史读写 `readQuizHistory(root)` / `appendQuizHistory(root, session)`（原子写入 `.workbench/quiz-history.json`，FIFO 保留最近 30 条）。
- [x] **M11.2 实现 A4 标准自考试卷打印渲染器（`renderPrintableQuizHtml`）**
  - 在 `src/core/quiz-engine.js` 实现高仿真 A4 纵向试卷 HTML 生成器：左侧装订线、标准卷头、动态大题得分汇总表、按题型分节与分值标注、选择题排版与主观题答题横线、`break-inside: avoid` 防截断，支持 `paper`（空白卷）与 `answer`（分页参考答案与解析）双模式，严格 HTML 转义防 XSS。
- [x] **M11.3 编写 M11 单元测试并通过**
  - 新增 `tests/quiz-engine.test.mjs`，覆盖：单选/多选归一化判分、本地抽卡与抽错题组卷、AI 题集 JSON 合法/非法解析拦截、历史记录 30 条 FIFO 截断、A4 空白卷与答案卷 HTML 渲染及 XSS 转义。

---

## Milestone 12：模拟测验 Host HTTP API 与错题/卡片闭环

- [x] **M12.1 实现 6 个模拟测验 HTTP 路由（`src/api/routes.js`）**
  - `POST /quiz/generate`：支持 AI 组卷（注入 `getQuizStyleInstruction`）与本地离线组卷。
  - `POST /quiz/grade-subjective`：直连 DSH 模型按采分点批改主观题。
  - `POST /quiz/complete`：客观题自动判分 + 合并主观自评/AI 批改 + 写入测验历史 + 可选记录专注时长 + 可选回写 `sourceCardId` 的 SM-2/FSRS 进度（答对=4 / 漏点=3 / 不会=1）+ 当 `preferences.quizWrongImportMode === 'auto'` 时自动批量写入错题本（重复跳过不中断）。
  - `POST /quiz/import-mistakes`：批量将结算页勾选的错题写入 `错题本.md`（复用跨进程写锁与去重机制）。
  - `GET /quiz/history`：返回最近 30 场测验历史。
  - `POST /quiz/export`：返回 A4 仿真试卷可打印 HTML（`mode: "paper" | "answer"`）。
- [x] **M12.2 编写 M12 HTTP 集成测试并通过**
  - 在 `tests/routes.test.mjs` 补充模拟测验全链路测试（本地抽卡组卷 → 交卷判分 → SM-2 联动 → `confirm` 手动入库与 `auto` 自动入库去重 → 历史查询 → A4 试卷导出）。

---

## Milestone 13：独立「模拟测验」Tab 前端 UI（`src/client.js`）

- [x] **M13.1 新增第 6 个独立 Tab「模拟测验」与组卷配置页**
  - 支持切换来源（AI 按科目 / AI 攻克木桶短板 / AI 按知识库文档 / AI 仿照真题卷出新题 / 本地背诵卡抽考 / 本地错题重做）、选择题型配比或题数、设置可选倒计时与「联动更新背诵卡进度」开关，下方附最近测验历史列表。
- [x] **M13.2 实现沉浸式作答页**
  - 顶部进度条 + 题号快速跳转 + 计时器 + 不确定标记；单选/多选点击作答、主观题多行输入；支持随时导出「空白 A4 打印卷」或点击「交卷」。
- [x] **M13.3 实现交卷结算、主观批改、错题入库与 A4 打印导出**
  - 交卷瞬间展示客观题得分；主观题提供「一键 AI 采分点批改」与「对照采分点自评（答对/漏点/不会）」双选；
  - 根据 `preferences.quizWrongImportMode` 展示「自动入库结果」或「默认全勾选错题 + 微调失分原因 + 一键批量写入错题本」；
  - 提供「打印空白重做卷（A4）」与「打印答案与解析卷（A4）」一键弹出打印预览窗口，完成后派发 `zikao-workbench:updated` 同步侧栏角标与概览。

---

## Milestone 14：v1.3.0 全量验证、Codex 独立审查与沙盒实测

- [x] **M14.1 全量语法校验与自动化测试通过**
  - `npm run check && npm test` 100% 通过（42/42）。
- [x] **M14.2 保持未提交状态交由 Codex CLI 独立审查并清零 P0/P1**
  - 已完成 Codex CLI 独立审计（产出 3 个 P0、10 个 P1、5 个 P2），全部问题已清零并复测 42/42 全通过。
- [x] **M14.3 独立纯净 DSH 沙盒实测并确认提交发布 `v1.3.0`**
  - 已在隔离端口 `3457` 全链路实测通过（0 控制台报错）：6 种来源组卷（含仿照真题卷）、10 分钟倒计时、切 Tab 草稿完整保留、交卷自评与 `POST /quiz/complete`（201）结算、SM-2/FSRS 联动 3 张、确认入库 1 道错题（错题本角标实时 +1）、历史记录入库数同步回写、`POST /quiz/export`（200）A4 仿真试卷 HTML 渲染及 WebView 弹窗拦截自动下载降级。

---

# v1.4.0 开发任务清单（多模板可视化配置 + SVG 复盘看板 + 专注首页模式）

> 依据 `SPEC.md` §11 拆解；按「偏好与多模板配置层 → 纯本地复盘统计引擎 → HTTP API → 前端 UI 与专注首页模式 → Codex 审查与沙盒实测」推进。

## Milestone 15：专注首页偏好、多模板库与可视化方案编辑底层

- [x] **M15.1 扩展偏好设置支持 `openWorkbenchOnStart`（`src/core/state-store.js`）**
  - 在 `DEFAULT_PREFERENCES` 新增 `openWorkbenchOnStart: true`，`updatePreferences` 严格校验布尔类型。
- [x] **M15.2 新增 3 套通用精选模板与模板扫描（`templates/`、`src/core/profile-store.js`）**
  - 新增 `kaoyan-general.profile.json`、`gongkao-general.profile.json`、`cert-general.profile.json`，均通过 `validateProfile` 严格校验。
  - 实现 `listTemplates()`、`updateProfileMeta(root, patch)`、`updateProfileCourses(root, courses)`（自动生成安全 `notesDir`/`cardsFile` 并拒绝受保护路径/重名冲突）。
  - 实现 AI 备考方案草案提示词与严格规范化校验 `buildAiProfilePrompt` / `parseAiProfileDraft(rawText, root)`。
- [x] **M15.3 编写 M15 单元测试并通过**
  - 新增 `tests/profile-v14.test.mjs`，覆盖：4 套模板全量合法性、meta/courses 原子更新与越界拦截、AI 方案 JSON 规范化校验与 `openWorkbenchOnStart` 布尔偏好校验。

---

## Milestone 16：纯本地零依赖复盘与趋势统计引擎

- [x] **M16.1 实现统计聚合引擎（`src/core/analytics.js`）**
  - 实现 `computeAnalyticsSummary`：90 天本地日期热力图（0..4 分级 + 累计时长/活跃天数/历史最长连打）、近 20 场测验得分率走势（支持科目筛选）、高频失分原因 Top 8 聚合与占比、近 30 天各科专注时长分布。
  - 实现 `buildAiDiagnosePrompt`（整合热力图、木桶短板、高频失分原因与近期测验走势，注入当前 `tutorStyle`）。
- [x] **M16.2 编写 M16 单元测试并通过**
  - 新增 `tests/analytics.test.mjs`，覆盖空数据、跨月/跨年 90 天热力图、历史最长连续打卡、失分原因归一化聚类与 30 天分科时长统计。

---

## Milestone 17：v1.4.0 HTTP API 与前端「复盘与配置」+ 专注首页模式

- [x] **M17.1 实现 6 个新增/扩展 HTTP 路由（`src/api/routes.js`）**
  - `GET /profile/templates`、`PUT /profile/meta`、`PUT /profile/courses`、`POST /profile/ai-generate`、`GET /analytics`、`POST /analytics/ai-diagnose`，以及 `dock-summary` 透传 `openWorkbenchOnStart`。
- [x] **M17.2 升级前端 UI（`src/client.js`）**
  - 实现启动自动直达学习工作台（`openWorkbenchOnStart` + `sessionStorage` 单次防打扰守卫）与偏好开关；
  - 升级未初始化引导页：展示 4 套精选模板卡片 + AI 一键建考期 + 本地 JSON 导入；
  - 将「考期与配置」升级为「复盘与配置」：顶部新增纯内联 SVG **90 天学习热力图**、**模拟测验得分率折线图**、**高频失分原因条形图**与**一键 AI 阶段复盘诊断**；下方新增可视化**考期/铁律编辑**、**科目增删改**、**AI 一键建考期**与 **JSON 导出/导入**。
- [x] **M17.3 编写 M17 HTTP 集成测试并通过**
  - 在 `tests/routes.test.mjs` 补充 v1.4.0 全链路集成测试（模板列表、meta/courses 更新、AI 方案草案校验、analytics 聚合与 `openWorkbenchOnStart` 透传）。

---

## Milestone 18：v1.4.0 全量验证、Codex 独立审查与沙盒实测

- [x] **M18.1 `npm run check && npm test` 全量通过（51/51）**
- [x] **M18.2 保持未提交状态交由 Codex CLI 独立审查并清零 P0/P1（2 P0 + 10 P1 + 5 P2 全部清零）**
- [x] **M18.3 独立纯净 DSH 沙盒实测（含启动自动直达首页、SVG 图表与可视化编辑，0 控制台错误）—— 待用户确认提交发布 `v1.4.0`**

---

# v1.5.0 任务清单（模块 A 整套真题原卷库 + 模块 D 刷卡快捷键与无损行内编辑/删除）

## Milestone 19：整套真题原卷库核心引擎（模块 A）

- [x] **M19.1 实现真题原卷存储与校验引擎（`src/core/exam-papers.js`）**
  - 定义 `validateExamPaper`（严格校验 `paperId`、`title`、`courseCode`、`items[1..80]`、单行防注入与安全分值）。
  - 实现 `.workbench/exam-papers/<paperId>.json` 原子读写：`listExamPapers`（自动聚合 `quiz-history.json` 的已刷次数/最近得分/最高得分）、`getExamPaper`、`saveExamPaper`、`deleteExamPaper`。
  - 实现 `buildExamPaperParsePrompt` 与 `parseAiExamPaperDraft`（支持从知识库真题文档或粘贴纯文本解析，容错清理 Markdown 围栏并严格校验）。
- [x] **M19.2 扩展 `src/core/quiz-engine.js` 支持 `source: 'exam_paper'`**
  - 将真题原卷无损转为 `quiz-engine` 可作答试卷（携带 `sourcePaperId`、`durationMinutes`、原大题顺序与分值），历史记录落盘 `sourcePaperId`。
- [x] **M19.3 编写 M19 单元测试并通过（`tests/exam-papers.test.mjs`）**

---

## Milestone 20：卡片与错题无损行内编辑与删除（模块 D 后端）

- [x] **M20.1 扩展 `src/core/cards-store.js` 实现 `updateCard` 与 `deleteCard`**
  - 锁内定位并无损重建目标卡片块，重解析校验不破坏其余卡片；
  - 改题干导致 `cardId` 变更时自动无缝迁移 `state.json` 复习进度；删除时清理对应进度。
- [x] **M20.2 扩展 `src/core/mistakes-store.js` 实现 `updateMistake` 与 `deleteMistake`**
  - 锁内按 `lineIndex` 精准替换/移除表格行，逐字节保留非表格内容；
  - 记录 ID 变更时无缝迁移 `mistakes-meta.json` 状态/复习次数/关联卡 ID；删除时清理覆盖元数据。
- [x] **M20.3 编写 M20 单元测试并通过（`tests/edit-delete-v15.test.mjs`）**

---

## Milestone 21：v1.5.0 HTTP API 与前端体验升级

- [x] **M21.1 接入 v1.5.0 HTTP API（`src/api/routes.js`）并更新 `package.json` 至 `1.5.0`**
  - 新增 `/exam-papers`（`GET`/`POST`）、`/exam-papers/detail`（`GET`）、`/exam-papers/parse`（`POST`）、`/exam-papers/save`（`POST`）、`/exam-papers/delete`（`POST`）、`/cards/update`（`POST`）、`/cards/delete`（`POST`）、`/mistakes/update`（`POST`）、`/mistakes/delete`（`POST`），扩展 `POST /quiz/generate` 支持 `exam_paper`。
- [x] **M21.2 升级前端 UI（`src/client.js`）**
  - 「模拟测验」Tab 新增「📚 整套真题原卷库」：真题卷库列表（已刷次数/最近得分率/一键开考/导出 JSON/删除）、3 种导入方式（知识库文档解析 / 粘贴纯文本解析 / 导入标准 JSON + 去知识库上传 PDF/照片/扫描件快捷跳转）、解析后逐题预览微调再入库；
  - 「卡片复习」Tab 新增防误触键盘快捷键（`Space` / `→` / `N` / `1-4` / `L` + 底部提示条），新增行内编辑表单与二次确认删除按钮；
  - 「错题本」Tab 新增行内编辑表单与二次确认删除按钮。
- [x] **M21.3 在 `tests/routes.test.mjs` 补充 v1.5.0 HTTP 端到端集成测试并通过**

---

## Milestone 22：v1.5.0 全量验证、Codex 独立审查与沙盒实测

- [x] **M22.1 `npm run check && npm test` 全量通过（59/59）**
- [x] **M22.2 保持未提交状态交由 Codex CLI 独立审查并清零 P0/P1（4 P0 + 10 P1 + 3 P2 全部清零）**
- [x] **M22.3 独立纯净 DSH 沙盒实测（真题原卷导入开考、刷卡快捷键、卡片/错题行内编辑与删除，0 控制台错误）—— 待用户确认提交发布 `v1.5.0`**

---

# v1.6.0 任务清单（可选外置本地 TTS 真人朗读 + AI 整套仿真大卷）

## Milestone 23：可选外置本地 TTS 引擎与安全代理

- [x] **M23.1 扩展偏好设置支持 `ttsConfig` 与密钥脱敏（`src/core/state-store.js`）**
  - 新增 `DEFAULT_PREFERENCES.ttsConfig`、`validateTtsBaseUrl`（仅放行本机回环 HTTP 与非内网 HTTPS，防 SSRF）、`redactTtsConfig`（屏蔽明文 `apiKey`，透传 `hasApiKey`）。
- [x] **M23.2 实现外置 OpenAI 兼容 TTS 代理引擎（`src/core/tts-proxy.js`）**
  - 实现 `synthesizeExternalSpeech`：原生 `fetch` 调用 `/audio/speech`，禁重定向、20s 超时、1500 字与 8 MB 响应体上限、可注入自定义 `fetchImpl` 便于单测。
- [x] **M23.3 编写 M23 单元测试并通过（`tests/tts-proxy.test.mjs`）**

---

## Milestone 24：AI 整套仿真大卷（20 / 28 题两阶段分批生成）

- [x] **M24.1 扩展 `src/core/quiz-engine.js` 支持 `full20` / `exam28` 预设与分批提示词构造**
  - 新增 `QUIZ_PRESETS.full20`（20 题 / 90 分钟）与 `QUIZ_PRESETS.exam28`（28 题 / 150 分钟），支持 `countsOverride` + `avoidTopics` 分批生成与客观题选项集合校验。
- [x] **M24.2 在 `src/api/routes.js` 实现两阶段分批组卷与 `POST /tts/speak` 路由，并升级 `package.json` 至 `1.6.0`**

---

## Milestone 25：v1.6.0 前端 UI 与集成测试

- [x] **M25.1 升级前端朗读引擎与配置 UI（`src/client.js`）**
  - `speakTextQueue` 自动支持 `external` 模式（分段请求 `/tts/speak` + `Audio` 播放 + 切卡/停止自动释放 Blob URL + 失败自动回退浏览器原生语音）；
  - 「复盘与配置」新增可选「外置本地 TTS 真人朗读配置」面板（含 Kokoro-FastAPI / Edge-TTS / Fish-Speech 一键预设 + 「🔊 测试朗读」按钮）；
  - 「模拟测验」新增 `full20` / `exam28` 大卷选项，答题页新增 **「💾 存入卷库」** 按钮。
- [x] **M25.2 在 `tests/routes.test.mjs` 补充 v1.6.0 端到端集成测试（外置 TTS 代理、密钥脱敏、20 题两阶段分批组卷）并更新 `README.md`**

---

## Milestone 26：v1.6.0 全量验证、Codex 独立审查与沙盒实测

- [x] **M26.1 `npm run check && npm test` 全量通过（64/64）**
- [x] **M26.2 保持未提交状态交由 Codex CLI 独立审查并清零 P0/P1（2 P0 + 10 P1 + 2 P2 全部清零）**
- [x] **M26.3 独立纯净 DSH 沙盒实测（外置 TTS 配置与回退、20/28 题大卷选项与存入卷库，0 控制台错误）—— 待用户确认提交发布 `v1.6.0`**

---

# v2.0.0 任务清单（「🎓 课程精讲」考纲分级交互式微课学习舱 · Codex CLI 编码 + 独立审计验收）

## Milestone 27：考纲分级微课引擎与本地存储（`src/core/lessons-store.js`）

- [x] **M27.1 实现微课存储与严格 Schema 校验（`src/core/lessons-store.js`）**
  - 实现 `validateLesson`、`listLessons`、`getLesson`、`saveLesson`、`deleteLesson`、`updateUnitProgress`、`appendUnitQa`、`saveUnitFeynman`（独立原子文件 `.workbench/lessons/<lessonId>.json`，保存/修改/删除共享同路径文件锁，禁止路径穿越与控制字符注入）。
  - 实现 `buildLessonGeneratePrompt`（自动接入同科 `syllabus` 考纲文档，明确要求按 `core` 精讲 / `understand` 辨析 / `skim` 略讲三档分配篇幅，随机 nonce 防注入）与 `parseAiLessonJson`（平衡花括号提取 + 严格校验 1..8 小节与客观题选项合法性）。
  - 实现 `buildFeynmanPrompt` / `parseFeynmanJson` 与 `buildUnitAskPrompt`。
- [x] **M27.2 编写 M27 单元测试并通过（`tests/lessons-store.test.mjs`）**
  - 覆盖：Schema 与路径安全拦截、考纲注入与 3 档 `depthTier` 解析、费曼点评 JSON 校验、进度更新、QA 20 条上限截断、删除与并发锁安全。

---

## Milestone 28：v2.0.0 HTTP API 与 `package.json` 升级

- [x] **M28.1 在 `src/api/routes.js` 接入 7 个静态微课路由并升级 `package.json` 至 `2.0.0`**
  - 新增 `GET /lessons`、`GET /lessons/detail`、`POST /lessons/generate`、`POST /lessons/progress`、`POST /lessons/feynman`、`POST /lessons/ask`、`POST /lessons/delete`；
  - `package.json` `check` 脚本纳入 `src/core/lessons-store.js`。
- [x] **M28.2 在 `tests/routes.test.mjs` 补充 v2.0.0 端到端 HTTP 集成测试并通过**
  - 覆盖：自动命中知识库 `syllabus` 考纲生成微课、进度切换、费曼点评、追问持久化与删除。

---

## Milestone 29：v2.0.0 前端「🎓 课程精讲」学习舱与 `README.md` 致谢

- [x] **M29.1 在 `src/client.js` 实现 `LessonsTab` 交互式微课学习舱与跨 Tab 联动**
  - 顶部新增「🎓 课程精讲」Tab；支持 3 种开课方式（知识库讲义 / 输入考点 / 首页木桶短板直达），支持选择或自动匹配考纲文档；
  - 左侧/顶部闯关进度条清晰展示各节 `🔥 核心精讲 / 📘 理解辨析 / ⚡ 知会略讲` 徽章与 `syllabusLevel` 标签；
  - 主学习区展示：大白话直觉（带「🔊 朗读本节」按钮）、采分点列表、易混概念对比表、随堂检验题（支持一键记错题）、费曼复述输入与 AI 点评、快捷追问（「换个生活例子重讲」「举道真题考法」+ 自由追问）、一键「✨ 本节采分点拆卡入库」；
  - 在「本地知识库」文档详情页新增「🎓 生成微课精讲」按钮，在「今日驾驶舱」木桶短板行新增「🎓 微课重学」按钮；
  - 注意防过期请求竞态（reqSeq）与异常优雅提示。
- [x] **M29.2 更新 `README.md` 补充 `v2.0.0` 特性与「致谢 / Inspiration（LookatStudy）」栏目**

---

## Milestone 30：v2.0.0 独立审计、修复清零与纯净 DSH 沙盒实测

- [x] **M30.1 `npm run check && npm test` 全量通过（69/69）**
- [x] **M30.2 保持未提交状态由独立审计员审查 `git diff` 并清零全部 P0/P1（0 P0 + 3 P1 + 1 P2 清零）**
- [x] **M30.3 独立纯净 DSH 沙盒实测（课程精讲开课、考纲精讲/略讲分级展示、随堂检验与费曼点评、跨 Tab 联动，0 控制台错误）—— 待用户确认提交发布 `v2.0.0`**
