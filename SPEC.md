# DSH 自考工作台（`@local/zikao-workbench`）— 架构规格说明书（`SPEC.md`）

- **项目代号**：`zikao-workbench`
- **插件包名**：`@local/zikao-workbench`
- **当前版本**：`v1.2.0`（在 v1.0.0 / v1.1.0 基础上新增助教风格切换、木桶原理最弱考点掌握度、原生语音朗读、DSH 输入框状态小胶囊；预留 v1.3.0 独立模拟测验模块）
- **运行平台**：DeepSeek Harness（DSH / Cordis 插件体系，Node.js `>=20`，零外部 Python/Bash 运行时依赖）
- **协同契约**：遵循同目录 `AGENTS.md`，开发拆解见 `TASKS.md`，独立审计输出至 `REVIEW.md`

---

## 1. 项目定位与两阶段路线

### 1.1 两阶段演进目标
1. **V1.0（本阶段 · 升级自用）**：
   - 作为**全新独立 DSH 插件**（`@local/zikao-workbench`），在开发与试用期与旧版 `@local/study-dashboard` **并存、互不干扰**。
   - 把现有「只读进度表」升级为「**可交互、带内置 SM-2 复习器、与 AI 助教形成读写闭环**」的自考工作台。
   - 无损兼容用户现有的 `<your-study-workspace>` 目录结构（笔记、背诵卡、错题本、周记录），**不破坏原 Markdown 可读性、Obsidian 兼容性与 Git 备份工作流**。
2. **V2.0（后续 · 商业化出售，V1.0 预留架构边界）**：
   - 所有专业、科目、考期、每周课表、铁律与时间窗均由 `study-profile.json` 驱动，**代码中零硬编码个人/省份/专业信息**。
   - 零外部环境依赖（纯 Node.js + DSH 宿主自带 React），用户安装插件即可运行，无需配置 Python、Excel 解析环境或 macOS launchd。
   - 预留模板包导入（`profile-template`）与初始化引导接口，未来可直接打包不同自考专业模板对外交付。

### 1.2 V1.0 核心功能范围（In-Scope）
1. **模块一：配置化数据源与考期看板**
   - `study-profile.json` 管理考期、科目、每周课表、学习时段、加班日保底规则、重要时间窗（报名/助学/英语/考试）。
   - 提供一次性迁移/初始化脚本（从默认模板或既有学习区结构生成初始配置），支持界面内直接增删改查时间窗与调整周课表。
2. **模块二：今日驾驶舱 + 专注计时打卡 + 加班保底模式**
   - 展示当前周次（基于 `profile.planStartDate` 计算）、今日科目与任务块。
   - 内置轻量专注计时器（支持正计时 / 25 分钟番茄钟，支持暂停/恢复/结束并记录有效学习分钟数）。
   - 一键切换**「加班日保底模式」**（例如仅保留 30 分钟保底任务：10 分钟词汇 + 20 分钟核心考点，不开新章）。
   - 一键打卡写入每日学习日志（`.workbench/state.json`），实时更新本周完成度与连续打卡天数。
3. **模块三：内置 SM-2 卡片复习器（自包含）**
   - 自动扫描各科目 `背诵卡.md`（按既有 `## 标签` + `Q:` / `A:` 格式）并同步卡片索引，支持在工作台内直接新增卡片（双向落盘至对应科目的 `背诵卡.md`）。
   - 内置标准 **SM-2 间隔重复算法**（`0~5` 或前端 4 档映射：忘了=1 / 困难=3 / 良好=4 / 简单=5），记录每张卡的 `easeFactor`、`intervalDays`、`repetitions`、`dueDate`、`lastReviewedAt`。
   - 提供「今日到期队列」沉浸式抽背卡片交互（翻面看采分点 → 评分 → 自动排下次复习日），不再依赖外部 LookAtStudy 插件。
4. **模块四：错题可交互流转 + AI 助教读写闭环**
   - 兼容解析 `03-真题与错题/错题本.md` 的标准 8 列 Markdown 表格，支持在工作台按科目、题型、掌握状态（`pending` 待复盘 / `reviewing` 重做中 / `mastered` 已掌握）筛选、记录重做结果、一键转为 SM-2 背诵卡。
   - **AI 助教闭环（双通道）**：
     - **面板快捷指令**：一键生成标准化助教指令（五段式讲今日考点 / 按今日进度出 3 道自考真题并按采分点批改 / 抽背到期错题 / 生成本周日复盘），一键复制即可在 DSH 对话中发出。
     - **AI 写入通道**：提供标准化 CLI 工具（`bin/zikao-cli.mjs`）及可选 DSH 原生 Tool 挂载，供 DSH 助教在批改完作答后直接结构化写入错题、追加背诵卡、记录学习打卡，面板自动刷新可见。

### 1.3 V1.0 明确不做（Out-of-Scope）
- 不修改或删除用户现有的 `tools/dashboard/`、`tools/plugin-study-dashboard/` 及 `00-计划/学习计划-2027年4月首考.xlsx`。
- 不在 V1.0 实现云端同步、多用户账号体系、支付/授权码系统（留作 V2.0 商业化阶段）。
- 不做 PDF OCR 识别或整本教材解析。

---

## 2. 工程目录结构

代码仓库目录结构：

```text
zikao-workbench/
├── AGENTS.md                       # 多 Agent 协同军规
├── SPEC.md                         # 本规格说明书
├── TASKS.md                        # 分阶段开发任务清单
├── REVIEW.md                       # 独立审计报告（审计阶段产出）
├── .gitignore
├── package.json                    # DSH 插件清单（@local/zikao-workbench）
├── cordis.patch.yml                # DSH bundle 挂载声明
├── icon.svg                        # 侧栏图标（纯内联 SVG）
├── locale/
│   ├── zh.json                     # 中文文案
│   └── en.json                     # 英文兜底文案
├── src/
│   ├── index.js                    # DSH Host 插件入口（路由、定时、可选 Tool 挂载）
│   ├── client.js                   # DSH Client 面板入口（window.__ModuleLoader__.load + React）
│   ├── core/
│   │   ├── workspace.js            # 工作区根目录解析与安全路径校验（防路径穿越/符号链接逃逸）
│   │   ├── atomic-fs.js            # 原子写文件（tmp + rename）与进程内写队列锁
│   │   ├── profile-store.js        # study-profile.json 读写、校验与默认模板生成
│   │   ├── state-store.js          # .workbench/state.json 读写（打卡、专注记录、加班标记）
│   │   ├── schedule.js             # 周次计算、今日任务块生成、加班保底模式切换、倒计时计算
│   │   ├── sm2.js                  # 纯函数 SM-2 间隔重复算法与队列排序
│   │   ├── cards-store.js          # 背诵卡.md 解析、增量追加、卡片 ID 稳定性与 SM-2 状态合并
│   │   ├── mistakes-store.js       # 错题本.md 表格解析、安全追加行、复盘状态叠加层
│   │   └── prompt-builder.js       # 标准化自考助教快捷指令生成器
│   └── api/
│       └── routes.js               # Host HTTP 路由注册器（统一错误格式、输入校验）
├── bin/
│   └── zikao-cli.mjs               # 供 DSH Agent / 终端调用的结构化读写 CLI
├── templates/
│   └── zhejiang-chinese-202704.profile.json  # 自用预设模板（浙江汉语言文学 2027.4 首考）
└── tests/
    ├── helpers/
    │   └── fixture.js              # 隔离测试学习区夹具（os.tmpdir）
    ├── sm2.test.mjs                # SM-2 算法与边界单测
    ├── schedule.test.mjs           # 周次/课表/加班保底/倒计时单测
    ├── cards-store.test.mjs        # 背诵卡 Markdown 解析、去重与追加单测
    ├── mistakes-store.test.mjs     # 错题本 Markdown 解析、保留非表格区块与追加单测
    ├── workspace-security.test.mjs # 路径穿越、符号链接、原子写入与并发锁测试
    ├── routes.test.mjs             # Host HTTP API 全接口集成测试
    └── cli.test.mjs                # zikao-cli 端到端测试
```

---

## 3. DSH 平台集成与并存规范

### 3.1 `package.json` 关键声明
- `"name": "@local/zikao-workbench"`
- `"type": "module"`
- `"exports"` 映射：`.` → `./src/index.js`，`./client` → `./src/client.js`，`./locale/*.json` → `./locale/*.json`，`./icon` → `./icon.svg`。
- `"dsh"` 配置：
  ```json
  {
    "bundle": { "patch": "./cordis.patch.yml" },
    "client": {
      "platform": "web",
      "immediately": true,
      "inject": ["slots", "locale"]
    }
  }
  ```

### 3.2 与旧版 `@local/study-dashboard` 的并存隔离
为确保与现有 `study-dashboard` 100% 和平共处：
1. **API 路由前缀隔离**：全部挂在 `/api/zikao-workbench/*`（不碰 `/api/study-dashboard/*`）。
2. **面板与命名空间隔离**：`NS = 'zikao-workbench'`，`PANEL_ID = 'zikao-workbench'`，CSS 标签 `data-plugin-css="zikao-workbench/panel.css"`，所有 CSS 类名以 `zw-` 为前缀。
3. **槽位不冲突**：
   - 注册 `main`（`key: 'zikao-workbench'`）
   - 注册 `sidebar.panellist`（`id: 'zikao-workbench'`, `order: 62`，紧挨旧版 `order: 60`）
   - **不抢占** `conversation.header.leading`（该槽位为 single 槽位，已被旧版占用，避免覆盖冲突）。
4. **存储目录隔离**：本插件私有状态统一放在目标学习区根目录下的 `.workbench/`，不修改 `tools/dashboard/data.json`。

### 3.3 工作区定位优先级（`workspace.js`）
按以下顺序解析目标学习区 `root`：
1. 插件配置 `config.root`（非空且存在）；
2. 环境变量 `ZIKAO_WORKBENCH_ROOT`（便于 CLI 与本地调试）；
3. DSH 已注册工作区中包含 `.workbench/study-profile.json` 或 `02-课程笔记` 的目录；
4. 若均未找到，返回结构化错误 `WORKSPACE_NOT_FOUND`（携带引导说明，绝不静默读写未知路径或返回假数据）。

---

## 4. 核心数据契约

### 4.1 `.workbench/study-profile.json`（配置化核心）
```json
{
  "schemaVersion": 1,
  "profileId": "zj-050101-202704",
  "title": "浙江自考 · 汉语言文学（专升本）",
  "examTarget": {
    "label": "2027 年 4 月首考",
    "examDate": "2027-04-10",
    "planStartDate": "2026-10-20",
    "weekStartDay": 1
  },
  "rules": [
    "22:30 前睡",
    "周日下午雷打不动休息",
    "真加班日只保 30 分钟，不开新章"
  ],
  "overtimeFallback": {
    "minutes": 30,
    "blocks": [
      { "id": "ot-vocab", "title": "英语核心词", "minutes": 10, "kind": "english" },
      { "id": "ot-core", "title": "背 1 个高频大题 / 刷到期卡片", "minutes": 20, "kind": "review" }
    ]
  },
  "courses": [
    {
      "code": "00037",
      "name": "美学",
      "credits": 6,
      "examTerm": "2027.4",
      "status": "active",
      "notesDir": "02-课程笔记/00037-美学",
      "cardsFile": "02-课程笔记/00037-美学/背诵卡.md",
      "color": "#6366f1"
    }
  ],
  "weeklySchedule": {
    "1": [
      { "id": "en-am", "time": "06:35-07:05", "title": "单词 + 听力", "courseCode": "ENGLISH", "kind": "english", "minutes": 30 },
      { "id": "main-pm", "time": "19:30-20:40", "title": "专业课学习 + 3 题验收", "courseCode": "00538", "kind": "main", "minutes": 70 }
    ]
  },
  "deadlines": [
    {
      "id": "dl-202704-exam",
      "title": "2027 年 4 月自考正式考试",
      "category": "exam",
      "date": "2027-04-10",
      "source": "01-考试信息/考试日程.md",
      "action": ""
    }
  ],
  "paths": {
    "mistakesFile": "03-真题与错题/错题本.md",
    "weeklyLogFile": "05-进度追踪/周记录.md"
  }
}
```
> 约束：`weeklySchedule` 键为 `"1"`（周一）至 `"7"`（周日）；`deadlines[].category` 枚举为 `exam` | `register` | `english` | `credit` | `other`。

### 4.2 `.workbench/state.json`（学习行为与打卡状态）
```json
{
  "schemaVersion": 1,
  "updatedAt": "2026-12-14T10:00:00.000Z",
  "daily": {
    "2026-12-14": {
      "overtimeMode": false,
      "completedBlockIds": ["en-am"],
      "focusMinutes": 35,
      "sessions": [
        {
          "id": "sess_1734170400000",
          "courseCode": "00538",
          "mode": "pomodoro",
          "minutes": 25,
          "note": "先秦散文",
          "completedAt": "2026-12-14T12:00:00.000Z"
        }
      ]
    }
  }
}
```

### 4.3 `.workbench/sm2-state.json`（内置 SM-2 卡片状态）
- 卡片内容事实源仍是各科 `背诵卡.md`（解析规则：`## <标签>` 下连续的 `Q: ...` 与多行 `A: ...`）。
- 每张卡片生成确定性 ID：`cardId = sha256(courseCode + "\n" + normalizedQuestion).slice(0, 16)`（归一化去首尾空白与多余连续空格，确保修改答案文本或调整文件顺序不会丢失复习进度）。
- `sm2-state.json` 按 `cardId` 存储：
  ```json
  {
    "schemaVersion": 1,
    "cards": {
      "a1b2c3d4e5f60708": {
        "repetitions": 2,
        "intervalDays": 6,
        "easeFactor": 2.5,
        "dueDate": "2026-12-20",
        "lastReviewedAt": "2026-12-14T12:10:00.000Z",
        "lapses": 0,
        "lastQuality": 4
      }
    }
  }
  ```
- **SM-2 算法精确规则（`sm2.js`）**：
  - 接受评分 `quality`（整数 `0..5`；UI 快捷按钮映射：忘了=`1`、困难=`3`、良好=`4`、简单=`5`）。
  - 若 `quality < 3`：
    - `repetitions = 0`
    - `intervalDays = 1`
    - `lapses += 1`
    - `easeFactor` 保持不变或按标准公式更新但不低于 `1.3`（本规格采用标准 SM-2：**`quality < 3` 时不重设 EF，仅重置 `repetitions=0, intervalDays=1`**，避免过早陷入“易度地狱”）。
  - 若 `quality >= 3`：
    - `repetitions === 0` → `intervalDays = 1`
    - `repetitions === 1` → `intervalDays = 6`
    - `repetitions >= 2` → `intervalDays = Math.round(prevInterval * prevEF)`
    - `repetitions += 1`
    - `newEF = prevEF + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))`
    - `easeFactor = Math.max(1.3, Number(newEF.toFixed(4)))`
  - `dueDate` 按本地日期 `YYYY-MM-DD` 加上 `intervalDays` 计算（纯日期计算，避免夏令时/UTC 偏移导致跨天错位）。
  - 新卡（尚未在 `sm2-state.json` 中出现）默认 `dueDate = today`，视为到期可复习。

### 4.4 错题本兼容解析与状态叠加层（`mistakes-store.js`）
- **Markdown 事实源**：`03-真题与错题/错题本.md`，兼容你现有 8 列格式：
  `| 日期 | 课程 | 题型 | 题目 / 考点 | 我的答案（错在哪） | 正确答案 / 采分点 | 失分原因 | 复习次数 |`
- **关键边界保护**：
  - 如现有真实 `错题本.md` 中存在空行、二级标题（如 `## 待做成背诵卡的题`）、列表项及后续追加的表格行，解析器必须**只提取合法的 8 列数据行**（跳过表头与 `|---|` 分隔行），并且**写入新错题时只能以安全追加方式写入，绝不覆写破坏文件中已有的标题、待办列表或注释**。
  - 若单元格内容含换行或管道符 `|`，追加写入前必须转义（`|` → `\|`，换行 → `<br>`），防止破坏 Markdown 表格结构。
- **状态叠加层**（`.workbench/mistakes-meta.json`）：
  - 以确定性 `mistakeId = sha256(date + "|" + course + "|" + topic).slice(0, 16)` 关联每条错题的工作台交互状态：
    `status`（`pending` | `reviewing` | `mastered`）、`reviewCount`、`lastReviewedAt`、`convertedCardId`（一键转背诵卡后的关联 ID）。

---

## 5. Host HTTP API 契约（`BASE = /api/zikao-workbench`）

所有接口统一返回 JSON：`{ "ok": true, "data": ... }` 或 `{ "ok": false, "error": { "code": "...", "message": "..." } }`。

| 方法与路径 | 用途 | 核心请求 / 响应 |
|---|---|---|
| `GET /overview` | 工作台首屏聚合数据 | 返回 `profile`、`today`（周次、今日任务、是否加班模式、打卡进度、倒计时）、`coursesSummary`（各科卡数/到期数/错题数）、`reviewSummary`（今日到期卡数）、`mistakesSummary`（待复盘数）、`warnings[]` |
| `POST /profile/init` | 初始化或重置 `study-profile.json` | `{ templateId?: "zhejiang-chinese-202704", profile?: {...} }`；若文件已存在且未传 `force: true` 则拒绝覆盖返回 `409` |
| `PUT /profile/deadlines` | 维护考期时间窗列表 | `{ deadlines: [...] }`，校验日期与必填字段后原子写入 `study-profile.json` |
| `POST /today/overtime` | 切换今日加班保底模式 | `{ date?: "YYYY-MM-DD", enabled: boolean }` |
| `POST /today/checkin` | 勾选/取消今日任务块 | `{ date?: "YYYY-MM-DD", blockId: string, done: boolean }` |
| `POST /today/focus` | 记录一次专注计时会话 | `{ date?: "YYYY-MM-DD", courseCode: string, mode: "pomodoro"|"stopwatch", minutes: number, note?: string }` |
| `GET /cards/due` | 获取到期背诵卡队列 | 支持 `?course=00037&limit=30&includeAll=false`，返回卡片详情 + 当前 SM-2 状态 |
| `POST /cards/review` | 提交一张卡的 SM-2 评分 | `{ cardId: string, quality: 0..5 }`，返回更新后的 SM-2 状态与下次到期日 |
| `POST /cards/create` | 新增背诵卡并同步写入 `背诵卡.md` | `{ courseCode: string, tag: string, question: string, answer: string }`，去重校验后安全追加至对应 `背诵卡.md` |
| `GET /mistakes` | 查询错题列表 | 支持 `?course=...&status=pending|reviewing|mastered&q=...` |
| `POST /mistakes/create` | 新增错题并安全追加至 `错题本.md` | `{ date?, course, questionType, topic, myAnswer, standardAnswer, reason }` |
| `POST /mistakes/status` | 更新错题复盘状态 | `{ mistakeId: string, status: "pending"|"reviewing"|"mastered", incrementReview?: boolean }` |
| `POST /mistakes/to-card` | 一键将错题转为背诵卡 | `{ mistakeId: string, courseCode: string, tag: string, question?: string, answer?: string }`，写入 `背诵卡.md` 并回写 `convertedCardId` |
| `POST /prompts/build` | 生成标准化 AI 助教指令 | `{ action: "teach_today"|"quiz_today"|"review_mistakes"|"weekly_retro", courseCode?: string }`，返回可直接复制发送的提示词文本 |

---

## 6. AI 助教闭环协议（`bin/zikao-cli.mjs` + 可选 DSH Tool）

1. **CLI 入口（100% 跨版本可用）**：
   `node bin/zikao-cli.mjs <command> --root <workspace> [options]`
   支持命令：
   - `overview`：输出今日学习上下文（周次、今日科目、待复盘错题、到期卡数），供助教开场快速读取；
   - `add-mistake --json '{...}'`：结构化追加错题至 `错题本.md` 并更新索引；
   - `add-card --json '{...}'`：结构化追加背诵卡至对应科目 `背诵卡.md`；
   - `checkin --block <id> [--minutes <n>]`：记录打卡/专注时长。
2. **可选原生 DSH Tool 挂载**：
   在 `src/index.js` 中探测宿主是否提供工具注册能力（如 `ctx.get('tools')`）；若存在且符合接口则注册 `zikao_get_overview`、`zikao_add_mistake`、`zikao_add_card`，否则静默降级为 HTTP API + CLI 双通道，绝不因宿主版本差异导致插件加载崩溃。

---

## 7. 前端面板设计规范（`src/client.js`）

1. **技术约束**：
   - 使用 DSH 宿主 `window.__ModuleLoader__.load` + `require('react')`（无 JSX 编译依赖，或通过构建产出纯 ESM/IIFE 兼容脚本；优先纯 `React.createElement` 零构建直跑，降低维护与分发复杂度）。
   - 样式严格使用 DSH 宿主主题变量 `--dsw-alias-*`，天然适配深浅色模式。
2. **顶部导航 4 Tab 布局**（清晰、低学习成本）：
   - **今日驾驶舱**：日期/周次/考试倒计时 Hero、加班保底开关、今日任务块勾选、内嵌专注计时器（番茄/正计时）、AI 助教快捷指令按钮组（一键复制）。
   - **卡片复习（SM-2）**：科目筛选、到期卡片计数、翻卡交互（题干 → 显示采分点答案 → 4 档评分按钮）、新增卡片弹窗。
   - **错题本**：科目/状态/关键词筛选、状态一键流转（待复盘 → 重做中 → 已掌握）、一键转背诵卡、新增错题弹窗。
   - **考期与配置**：三科进度/卡数/错题统计、时间窗倒计时与增删编辑、学习铁律展示、工作区路径与数据告警折叠区。
3. **容错纪律**：
   - 任何 API 失败或未初始化 `study-profile.json` 时，展示清晰引导卡片（提供「一键初始化浙江汉语言 2027.4 模板」按钮），绝不白屏崩溃、绝不伪造假数据。

---

## 8. 安全与健壮性边界

1. **路径穿越与符号链接防护**：所有读写路径必须通过 `resolveSafePath(root, relativePath)` 校验，确保 `path.resolve` 及真实父目录 `realpath` 均严格位于 `root` 内，拒绝 `..` 逃逸与越界符号链接。
2. **原子写入与并发串行化**：所有 JSON / Markdown 写入统一经由 `atomic-fs.js`（同目录临时文件 + `rename` 原子替换 + 按文件路径串行化的异步写锁队列），防止面板与 AI CLI 并发写入损坏文件。
3. **输入校验与体量限制**：HTTP POST/PUT 严格校验 JSON 字段类型、长度上限（如单条错题/卡片字段 `<= 4000` 字符、专注分钟数 `1..600`、SM-2 `quality` 严格整数 `0..5`），非法输入返回 `400`。
4. **真实数据零污染**：测试套件全部运行在 `os.tmpdir()` 生成的隔离夹具目录中。

---

## 9. v1.2.0 增量规格（体验升级与木桶掌握度闭环）

本节定义 `v1.2.0` 在 `v1.1.0`（五大核心模块 + 本地知识库）基础上的 4 项增量能力。所有改动继续保持**零外部运行时依赖**、**Markdown/Obsidian 100% 兼容**与**跨进程文件锁安全边界**。

### 9.1 偏好设置数据契约（`.workbench/state.json`）

在 `.workbench/state.json` 顶层新增可选对象 `preferences`（向后兼容旧状态文件，缺失时按默认值补全）：

```json
{
  "schemaVersion": 1,
  "updatedAt": "2026-12-14T16:00:00.000Z",
  "preferences": {
    "tutorStyle": "direct",
    "quizWrongImportMode": "confirm"
  },
  "daily": {}
}
```

- `tutorStyle`：枚举 `'direct'`（直讲，默认）| `'socratic'`（引导）| `'exam'`（实战）。
- `quizWrongImportMode`（为 v1.3.0 独立模拟测验预留）：枚举 `'confirm'`（结算页默认勾选确认后批量入库，默认）| `'auto'`（交卷判错自动写入错题本）。

### 9.2 助教风格切换（`src/core/prompt-builder.js` & `src/core/ai-runner.js`）

定义统一风格注册表 `TUTOR_STYLES`：

| key | 名称 | 核心教学约束 |
|---|---|---|
| `direct` | 直讲（默认） | 教材标准口径 + 采分关键词 + 易混坑，直给高效，不废话 |
| `socratic` | 引导 | 苏格拉底式分步提问：每次先抛 1 个启发问题引导思考，等用户作答后再展开核心要点 |
| `exam` | 实战 | 真题命题视角 + 阅卷踩分点拆解 + 标准答题模板 + 高频扣分陷阱 |

**生效边界**：
1. 注入 `buildAssistantPrompt()` 的所有助教快捷指令（`teach_today` / `quiz_today` / `review_mistakes` / `weekly_retro` / `variant_question`）；
2. 注入知识库 AI 教学/自测动作（`outline` 提炼框架、`quiz` 按原文出 3 题）；
3. **严禁注入**纯结构化提取任务（`split_to_cards` 拆卡格式、OCR 校对排版），避免破坏固定格式解析。

### 9.3 按「最弱考点」追踪掌握度（木桶原理，`src/core/mastery.js`）

- **考点分组**：直接复用各科 `背诵卡.md` 的 `## 标签`（`tag`），零新增 Markdown 语法。
- **双指标分离原则**：明确区分 **已学掌握度（木桶短板）** 与 **学习覆盖率（已学 / 总卡数）**；从未复习过的新卡（`!card.state.lastReviewedAt`）只计入未学数与覆盖率分母，**不作为 `0` 分拉低木桶短板**。
- **单卡掌握分 `score`（整数 `0..100`，纯函数）**：
  - 未学卡返回 `null`。
  - **FSRS 卡**（`engine === 'fsrs'` 且存在合法 `stability`）：
    - 计算距上次复习经过天数 `elapsedDays = Math.max(0, diffDays(lastDate, todayStr))`；
    - 实时记忆可提取性 `R = Math.pow(1 + elapsedDays / (9 * stability), -1)`；
    - 遗忘惩罚 `lapsePenalty = Math.min(20, lapses * 4)`；
    - `score = clamp(Math.round(R * 100 - lapsePenalty), 0, 100)`。
  - **SM-2 卡**（默认 / 经典引擎）：
    - 基础分：若 `repetitions === 0`（刚答错重置）基础分为 `35`；否则 `base = Math.min(95, 55 + repetitions * 10 + Math.min(20, Math.round((easeFactor - 1.3) * 12)))`；
    - 逾期衰减：若 `dueDate < todayStr`，`overdueDays = diffDays(dueDate, todayStr)`，`overduePenalty = Math.min(45, overdueDays * 5)`；
    - 遗忘惩罚：`lapsePenalty = Math.min(20, lapses * 4)`；
    - `score = clamp(Math.round(base - overduePenalty - lapsePenalty), 0, 100)`。
- **考点组（`courseCode + tag`）聚合**：
  - `totalCount`、`studiedCount`、`newCount`、`coveragePct`（`totalCount > 0 ? Math.round(studiedCount / totalCount * 100) : 0`）；
  - `weakestScore`：该组已学卡中的最低 `score`（`studiedCount === 0` 时为 `null`）；
  - `weakCardCount`：已学卡中 `score < 60` 或 `lapses >= 2` 的卡片数；
  - `dueCount`：该组当前到期卡数。
- **科目汇总与全局短板排行**：
  - 科目 `weakestScore` = 该科所有已学考点组中最低的 `weakestScore`（若全科均未学则为 `null`），并标注 `weakestTag`；
  - 全局 `weakestTopics`：过滤 `studiedCount > 0` 的考点组，按 `weakestScore` 升序 → `weakCardCount` 降序 → `dueCount` 降序排列，默认返回 Top 5；
  - 前端在「今日驾驶舱」与「考期与配置」展示各科「木桶掌握度 + 覆盖率」双进度条与「木桶短板 Top 5 考点」，点击考点一键跳至「卡片复习」并按 `course + tag` 定向开刷。

### 9.4 卡片 / 知识库浏览器原生语音朗读（零外部依赖，`src/client.js`）

- 基于浏览器原生 `window.speechSynthesis`（无后端、无第三方库、跨平台离线可用）；若宿主环境不支持或无可用语音，优雅隐藏朗读按钮。
- **文本清洗与分段队列**：
  - 清洗 Markdown 语法（标题 `#`、加粗/斜体 `*`/`_`、表格竖线与分隔行、行内代码反引号、代码块围栏、链接 `[text](url)` 仅保留 `text`）；
  - 按中文/英文句末标点与换行切分为每段不超过 `120` 字的队列逐段 `speak()`，彻底规避 Chromium 长文本超过约 15 秒静默中断问题。
- **交互功能**：
  - **卡片复习**：支持「朗读题干」「朗读答案」及「自动听背模式」（自动读题干 → 停顿 3.5 秒思考 → 自动翻面并朗读答案）；
  - **本地知识库**：文档阅读区提供「朗读本篇 / 暂停 / 继续 / 停止」控制条；
  - **偏好记忆**：语速（`0.8x` / `1.0x` / `1.25x` / `1.5x`）存 `localStorage`，自动优先选择 `zh-CN` / `zh` 中文语音；
  - **生命周期安全**：切换 Tab、切换卡片/文档、或组件卸载时强制执行 `window.speechSynthesis.cancel()`，防止后台幽灵朗读。

### 9.5 DSH 对话输入框状态小胶囊（`conversation.composer.dock`）

- **防御性注册**：在 `src/client.js` 的 `apply(ctx)` 中使用 `try { ctx.slots.inject('conversation.composer.dock', ...) } catch {}` 注册轻量胶囊组件，若当前 DSH 宿主版本无该槽位则静默降级，绝不影响主面板与对话页。
- **展示与样式**：
  - 极简紧凑单行胶囊（沿用 `--dsw-alias-*` 主题变量，前缀 `zw-dock-*`），展示：`到期 X 卡 · 连打 Y 天`（未初始化工作区时静默返回 `null`）；
  - 悬浮 `title` 提示待复盘错题数、今日专注分钟与当前助教风格。
- **事件驱动刷新（拒绝高频轮询）**：
  - 挂载时请求一次轻量接口 `GET /api/zikao-workbench/dock-summary`；
  - 工作台内打卡、刷卡、改错题或切风格后派发 `window.dispatchEvent(new CustomEvent('zikao-workbench:updated'))`，胶囊即时刷新；
  - 页面重新回到前台（`visibilitychange`）时做防抖刷新（间隔 `>= 30s`）。
- **点击交互**：
  - 优先尝试调用 DSH 宿主面板切换能力（如点击侧栏对应面板入口或槽位提供的导航方法）切回 `zikao-workbench`；
  - 若无可用导航通道，降级为展开轻量 Popover 摘要（今日进度 + 一键复制今日助教指令）。

### 9.6 v1.2.0 新增与变更 HTTP API

| 方法与路径 | 用途 | 核心请求 / 响应 |
|---|---|---|
| `PUT /api/zikao-workbench/preferences` | 更新用户偏好设置 | `{ tutorStyle?: "direct"|"socratic"|"exam", quizWrongImportMode?: "confirm"|"auto" }`，严格枚举校验后原子写入 `.workbench/state.json` |
| `GET /api/zikao-workbench/dock-summary` | 输入框胶囊轻量摘要 | 返回 `{ initialized, dueToday, streakDays, mistakesPending, focusMinutesToday, overtimeMode, tutorStyle }` |
| `GET /api/zikao-workbench/overview`（扩展） | 首屏聚合数据 | 新增 `preferences`、`masterySummary`（`weakestTopics[]`、`coursesMastery[]`）及 `coursesSummary[].mastery` |
| `GET /api/zikao-workbench/cards/due`（扩展） | 获取到期卡片队列 | 新增可选查询参数 `?tag=<考点标签>`，支持从木桶短板一键定向刷卡 |
| `POST /api/zikao-workbench/prompts/build`（扩展） | 生成助教指令 | 自动读取 `preferences.tutorStyle`（也支持请求体显式传 `tutorStyle` 覆盖） |
| `POST /api/zikao-workbench/kb/ai-action`（扩展） | 知识库 AI 动作 | `outline` 与 `quiz` 动作自动应用当前 `tutorStyle` |

---

## 10. v1.3.0 路线图预留（本阶段暂不实现）

- **独立「模拟测验」Tab**：支持 AI 组卷（按科目 / 木桶短板考点 / 知识库文档）与本地快速抽考（零模型离线可用），客观题本地确定性判分，主观题支持 AI 按采分点批改（沿用当前助教风格）或对照自评。
- **错题入库策略可配置**：复用 v1.2.0 预留的 `preferences.quizWrongImportMode`（`confirm` 结算页默认勾选确认批量入库 vs `auto` 交卷判错自动写入 `错题本.md`）。
