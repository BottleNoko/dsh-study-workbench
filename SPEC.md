# 求索 · DSH Study（`dsh-study-workbench`）— 架构规格说明书（`SPEC.md`）

> **v2.0.0 命名与迁移说明（P2-02）**：本项目已正式升级为开源通用自主学习工作台 **求索 · DSH Study**，下文历史章节保留 v1.x 演进时的原始命名背景；现行对外标识与兼容边界以下表为准：
>
> | 维度 | 旧标识（v1.x） | 现行标识（v2.0.0+） | 兼容策略 |
> |---|---|---|---|
> | npm 包名 & 客户端模块 ID | `@local/zikao-workbench` | `dsh-study-workbench` | 需按新包名重新挂载 |
> | Cordis 插件 ID / 面板 / NS | `zikao-workbench` | `study-workbench` | 需按新插件 ID 配置 |
> | HTTP API 前缀 | `/api/zikao-workbench` | `/api/study-workbench` | 仅保留新前缀 |
> | 宿主工具名 | `zikao_get_overview` / `zikao_add_mistake` / `zikao_add_card` | `study_get_overview` / `study_add_mistake` / `study_add_card` | 仅保留新工具名 |
> | CLI 脚本与命令 | `bin/zikao-cli.mjs` / `zikao-workbench` | `bin/study-cli.mjs` / `study-workbench` | 仅保留新命令名 |
> | 环境变量（学习区根） | `ZIKAO_WORKBENCH_ROOT` | `STUDY_WORKBENCH_ROOT` | **向后兼容旧变量**（新变量优先；纯空白值直接拒绝） |
> | 环境变量（沙盒端口） | `ZIKAO_DSH_PORT` | `STUDY_DSH_PORT` | `sandbox-dsh.sh` 支持空值回退至旧变量与默认端口 3456 |
> | 本地学习区数据文件 | `.workbench/study-profile.json`、`sm2-state.json`、`state.json` 等 | 保持完全一致 | **100% 无损兼容既有学习区数据** |
> | 浏览器语音偏好存储 | `zikao-workbench:tts-rate` / `tts-voice` | `study-workbench:tts-rate` / `tts-voice` | 读取时自动回退兼容旧 key |
> | 引导隐藏偏好 | 无 | `study-workbench:onboarding-guide-dismissed:<scope>` | 按学习区独立隔离 |

- **项目代号**：`study-workbench`（原 `zikao-workbench`）
- **插件包名**：`dsh-study-workbench`（原 `@local/zikao-workbench`）
- **当前版本**：`v2.0.0`（在 v1.4–v1.6 基础上新增考纲分级课程精讲、Apple HIG 原生视觉重设计、通用自考模板、30 秒模板定制、无门槛 3 步引导与首次学习成果卡）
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

## 10. v1.3.0 增量规格（独立模拟测验模式 + 错题入库 + A4 仿真试卷打印）

本节定义 `v1.3.0` 的独立模拟测验闭环。继续保持**零外部运行时依赖**、**跨进程文件锁安全边界**与**真实学习区零污染**。

### 10.1 测验数据契约与历史记录（`.workbench/quiz-history.json`）

- **单题标准结构（`QuizQuestion`）**：
  ```json
  {
    "id": "q_1",
    "type": "single",
    "tag": "审美形态",
    "score": 2,
    "stem": "下列属于优美核心特征的是（　　）",
    "options": ["A. 粗犷巨大", "B. 和谐静穆", "C. 尖锐冲突", "D. 痛感转化"],
    "answer": "B",
    "explanation": "优美以和谐、静穆、形式感强为核心特征。",
    "sourceCardId": null
  }
  ```
  - `type` 枚举：`'single'`（单选，默认 2 分）| `'multiple'`（多选，默认 3 分）| `'term'`（名词解释，默认 5 分）| `'short'`（简答，默认 10 分）。
  - `sourceCardId`：当题目来自本地 `背诵卡.md` 抽考时携带原 `cardId`，用于交卷后可选联动 SM-2/FSRS 复习状态。

- **测验历史存储（`.workbench/quiz-history.json`）**：
  ```json
  {
    "schemaVersion": 1,
    "sessions": [
      {
        "sessionId": "quiz_1734172000000_ab12",
        "createdAt": "2026-12-14T16:55:00.000Z",
        "date": "2026-12-14",
        "courseCode": "00037",
        "courseName": "美学",
        "source": "ai_weakest",
        "title": "美学 · 木桶短板专项模拟卷",
        "totalQuestions": 5,
        "earnedScore": 14,
        "totalScore": 20,
        "accuracyPct": 70,
        "durationSec": 420,
        "wrongCount": 2,
        "importedMistakesCount": 2
      }
    ]
  }
  ```
  - 仅保留最近 **30 条**记录（FIFO 截断），经由 `atomic-fs.js` 原子写入。

### 10.2 双引擎组卷（`src/core/quiz-engine.js`）

1. **AI 现场出卷（`source: "ai_course" | "ai_weakest" | "ai_kb" | "ai_exam_mimic"`）**：
   - 支持按科目、按木桶最弱考点 Top 3（自动读取 `computeMasterySummary`）、按知识库指定文档（`docId`）出卷，或**仿照本地知识库中已上传的真题卷（`ai_exam_mimic` + `docId`）**分析其设问口吻、题型难度与干扰项套路，命制同风格同难度但全新题干与选项的仿真模拟卷（不照搬原题）；
   - 预设题型配比 `preset`：
     - `quick5`（快速 5 题：3 单选 + 1 多选 + 1 简答/名解，默认）；
     - `objective5`（客观冲刺 5 题：3 单选 + 2 多选）；
     - `full8`（全真小卷 8 题：4 单选 + 2 多选 + 1 名词解释 + 1 简答）。
   - 调用 `invokeHostLlm` 并结合 `getQuizStyleInstruction(tutorStyle)`，严格校验返回的 JSON 题集结构（合法 `type`、非空 `stem`/`answer`、选择题至少 2 个选项）；若解析失败返回 `502 AI_PARSE_FAILED`，绝不伪造空题。
2. **本地快速抽考（`source: "local_cards" | "local_mistakes"`，离线零模型耗时）**：
   - `local_cards`：从目标科目（可选 `tag` 或优先木桶短板/到期卡）的 `背诵卡.md` 中抽取 `count`（3..15，默认 5）张卡，转为 `short` 题并携带 `sourceCardId`；
   - `local_mistakes`：从目标科目待复盘/重做中 `错题本.md` 中抽取 `count` 道错题，还原完整 `originalQuestion`（若无则用 `topic`）组成重做卷。

### 10.3 混合判分、主观批改与 SM-2/FSRS 联动

- **客观题确定性自动判分（纯函数 `gradeObjectiveAnswer`）**：
  - 提取选项字母 `A–F`、转大写、去重排序后精确比对（如 `"b, a"` 与 `"AB"` 判定一致）；
  - 单选/多选完全匹配得满分，否则 `0` 分（标记 `passed: false`）。
- **主观题双通道批改（不阻塞交卷）**：
  - 交卷瞬间客观题立即出分；
  - 主观题支持：
    1. **自评模式**：展开标准采分点，用户选择「答对（满分）/ 部分漏点（半分，记错题）/ 不会（0 分，记错题）」；
    2. **一键 AI 采分点批改**（`POST /api/zikao-workbench/quiz/grade-subjective`）：直连 DSH 模型并应用当前 `tutorStyle`，返回结构化 `{ passed, earnedScore, hitPoints[], missingPoints[], feedback, reason }`。
- **本地抽卡测验联动 SM-2 / FSRS（默认开启，可取消勾选）**：
  - 当题目携带 `sourceCardId` 且用户开启「同步更新背诵卡复习进度」时：
    - 答对 → 按 `quality = 4`（良好）调用 `submitCardReview`；
    - 部分漏点 → 按 `quality = 3`（困难）调用 `submitCardReview`；
    - 不会 → 按 `quality = 1`（忘了）调用 `submitCardReview`。

### 10.4 错题入库闭环（严格遵循 `preferences.quizWrongImportMode`）

- 每道判错/未掌握题目自动拼装标准 8 列错题对象：
  - `course`: `${courseCode} ${courseName}`
  - `questionType`: 单选 / 多选 / 名词解释 / 简答
  - `topic`: `${tag} · ${stem首行摘要}`
  - `originalQuestion`: 完整题干 + 换行分隔的 `A/B/C/D` 选项
  - `myAnswer`: 用户实际作答（未作答记「（未作答）」）
  - `standardAnswer`: 标准答案 + 采分点解析摘要
  - `reason`: AI 批改给出的失分原因或默认「模拟测验答错/漏采分点」（确认模式下允许用户入库前微调）
- **双模式执行**：
  - `confirm`（默认）：结算页默认勾选全部错题，用户可取消勾选粗心题后点击「批量写入错题本」调用 `POST /api/zikao-workbench/quiz/import-mistakes`；
  - `auto`：交卷（或主观题批改/自评定稿）后自动调用批量入库，遇到重复错题（`409`）自动计数跳过不中断整批写入，结算页明确展示「已自动入库 X 道，重复跳过 Y 道」。

### 10.5 A4 标准自考试卷打印导出（`renderPrintableQuizHtml`）

参考高等教育自学考试 A4 纵向试卷排版规范，新增纯函数 `renderPrintableQuizHtml({ profileTitle, paper, answersMap, resultsMap, mode })`：
- **A4 纵向打印样式**：`@page { size: A4 portrait; margin: 20mm 18mm 20mm 26mm; }`，左侧预留装订/密封线区域（竖向虚线 +「密 封 线 内 不 要 答 题」提示）；
- **标准卷头**：主标题（宋体加粗居中）+ 副标题（课程名与卷别）+ 考生信息栏（姓名/日期/用时）+ 动态大题得分汇总表（按本卷实际包含题型自动生成列与总分）；
- **规范正文排版**：按「一、单项选择题」「二、多项选择题」「三、名词解释题」「四、简答题」分节并标明每大题题数与分值；选择题短选项双栏/单行，长选项分行；每题 `break-inside: avoid` 防跨页拦腰截断；
- **双模式导出**：
  - `mode = "paper"`（**空白试卷版**）：隐藏答案与解析，名词解释预留 4 行答题横线、简答题预留 6 行答题横线，浏览器 `Cmd/Ctrl+P` 即可打印手写；
  - `mode = "answer"`（**答案与解析版**）：卷尾强制分页（`page-break-before: always`）输出「参考答案及评分参考」，标注每题标准答案、采分点解析及本次作答对错。
- 所有动态文本严格经由 HTML 实体转义，零 XSS 风险。

### 10.6 v1.3.0 新增 HTTP API（`BASE = /api/zikao-workbench`）

| 方法与路径 | 用途 | 核心请求 / 响应 |
|---|---|---|
| `POST /quiz/generate` | 生成模拟测验试卷 | `{ source, courseCode, preset?, count?, tag?, docId? }` → 返回 `{ paper, model? }` |
| `POST /quiz/grade-subjective` | AI 按采分点批改主观题 | `{ courseCode, items: [{ id, type, stem, standardAnswer, maxScore, userAnswer }] }` → 返回逐题批改结果 |
| `POST /quiz/complete` | 结算测验、存历史、可选记专注与联动卡片 | `{ paper, answers, subjectiveGrades?, durationSec, recordFocus?, syncCards? }` → 返回 `{ session, gradedItems, wrongItems, autoImported? }` |
| `POST /quiz/import-mistakes` | 批量将选中的测验错题写入 `错题本.md` | `{ courseCode, items: [...] }` → 返回 `{ addedCount, skippedCount, failedCount }` |
| `GET /quiz/history` | 查询最近 30 场测验历史 | 返回 `{ items: [...] }` |
| `POST /quiz/export` | 渲染 A4 仿真试卷可打印 HTML | `{ paper, answers?, gradedItems?, mode: "paper"|"answer" }` → 返回 `text/html` |

---

## 11. v1.4.0 增量规格（多模板可视化方案配置 + SVG 复盘统计看板 + 专注首页模式）

本节定义 `v1.4.0` 的三大体验升级，继续保持**零外部运行时依赖**、**跨进程原子写入安全边界**与**顶部 6 Tab 清爽导航**（原「考期与配置」升级为「复盘与配置」）。

### 11.1 专注首页模式（启动 DSH 自动直达学习工作台）

- **偏好字段扩展**（`.workbench/state.json` 的 `preferences`）：
  - 新增 `openWorkbenchOnStart`：严格布尔值，默认 `true`（在 `PUT /api/zikao-workbench/preferences` 与 `GET /api/zikao-workbench/dock-summary` 中同步透传）。
- **单次无干扰切换策略（`src/client.js`）**：
  - 插件客户端启动后读取 `/dock-summary`；当 `initialized === true && openWorkbenchOnStart === true` 且本浏览器会话尚未执行自动跳转（`sessionStorage.getItem('zikao-workbench:auto-opened')` 为空）时：
  - 温和探测侧栏工作台入口（`[data-panel-id="zikao-workbench"]` 或侧栏容器内 `button[aria-label="学习工作台"]`，最多等待 `3000ms`），触发一次点击进入学习工作台并写入 `sessionStorage` 标记；
  - 本次会话内用户手动切回对话页后**绝不再拉回**；用户可随时在「复盘与配置 → 偏好设置」关闭该开关。

### 11.2 多专业精选模板、可视化方案配置与 AI 一键建考期（`src/core/profile-store.js`）

1. **内置 4 套开箱即用模板（`templates/`）**：
   - `zhejiang-chinese-202704.profile.json`（浙江自考 · 汉语言文学专升本）；
   - `kaoyan-general.profile.json`（全国硕士研究生招生考试通用）；
   - `gongkao-general.profile.json`（公务员考试通用 · 行测与申论）；
   - `cert-general.profile.json`（通用职业资格证/技能备考）。
   - 新增 `listTemplates()` 动态扫描 `templates/*.profile.json`，返回 `{ templateId, title, examLabel, courseCount, coursesPreview }` 供引导页与配置页展示。
2. **可视化方案编辑与导入/导出**：
   - `updateProfileMeta(root, { title, examTarget, rules, overtimeFallback })`：在写锁内合并并经 `validateProfile` 全量校验后原子写入；
   - `updateProfileCourses(root, courses)`：在写锁内更新科目列表；对新增且未指定 `cardsFile`/`notesDir` 的科目，按安全规范自动生成 `02-课程笔记/<code>-<safeName>` 与 `02-课程笔记/<code>-<safeName>/背诵卡.md`，并经 `validateProfile` 拦截受保护路径、重复代码与目标冲突；
   - 前端支持一键导出当前 `study-profile.json` 下载，以及选择本地 `.json` 配置包预览确认后调用 `POST /profile/init`（`force: true`）导入。
3. **AI 一键生成备考方案（`POST /profile/ai-generate`）**：
   - 接收 `{ goalText, examDate?, dailyMinutes? }`，调用 `invokeHostLlm` 产出严格 JSON 结构的 `study-profile.json` 草案；
   - 服务端规范化并经 `validateProfile(candidate, root)` 强校验（自动补齐安全 `notesDir`/`cardsFile`/`paths` 与合法 `weeklySchedule` ID，绝不放行越界路径），返回草案供用户预览微调，确认后显式调用 `POST /profile/init`（未初始化）或 `POST /profile/init`（`force: true`，已有方案时需明确确认）落盘。

### 11.3 纯本地零依赖 SVG 复盘与趋势看板（`src/core/analytics.js`）

- **纯函数统计聚合 `computeAnalyticsSummary({ profile, state, mistakes, quizHistory, masterySummary, todayStr, days = 90 })`**：
  - **90 天学习热力图（`heatmap`）**：按本地日期生成连续 `days` 天（`30..180`，默认 `90`）网格，每格含 `{ date, weekday, focusMinutes, completedBlocks, overtimeMode, level }`（`level` `0..4`：`0` / `1..24m` / `25..59m` / `60..119m` / `>=120m`），并汇总 `totalFocusMinutes`、`activeDays`、`longestStreakDays`、`overtimeDays`；
  - **模拟测验得分率走势（`quizTrend`）**：按时间正序返回最近 20 场测验 `{ sessionId, date, courseCode, courseName, title, accuracyPct, earnedScore, totalScore }`；
  - **高频失分原因 Top 8（`reasonBreakdown`）**：对 `错题本.md` 中每条错题的 `reason` 清洗归一化并聚合计数与占比；
  - **近 30 天各科专注时长分布（`courseFocus30d`）**：汇总 `daily[].sessions` 中近 30 天按科目分钟数与占比。
- **前端纯内联 SVG 呈现（置顶于「复盘与配置」Tab）**：
  - 90 天 GitHub 风格热力图 SVG（悬浮 `title` 显示日期与分钟数）；
  - 模拟测验正确率折线图 SVG（支持按科目筛选）；
  - 高频失分原因横向条形图与各科投入占比；
  - **一键「AI 阶段性复盘诊断」**（`POST /analytics/ai-diagnose`）：自动整合热力图统计、木桶短板 Top 5、高频失分原因 Top 5 与近 5 场测验走势，遵循当前 `tutorStyle` 输出精炼诊断与 3 条可量化下周动作。

### 11.4 v1.4.0 新增与变更 HTTP API（`BASE = /api/zikao-workbench`）

| 方法与路径 | 用途 | 核心请求 / 响应 |
|---|---|---|
| `GET /profile/templates` | 获取内置精选方案模板列表 | 返回 `{ items: [{ templateId, title, examLabel, courseCount, coursesPreview }] }` |
| `PUT /profile/meta` | 可视化更新方案元信息与铁律 | `{ title, examTarget, rules, overtimeFallback? }` → 返回 `{ profile }` |
| `PUT /profile/courses` | 可视化增删改科目列表 | `{ courses: [...] }` → 校验路径与唯一性后原子写入并返回 `{ profile }` |
| `POST /profile/ai-generate` | AI 根据一句话目标生成备考方案草案 | `{ goalText, examDate?, dailyMinutes? }` → 返回 `{ draftProfile, model }`（不直接覆写磁盘） |
| `GET /analytics` | 获取复盘与趋势聚合数据 | 支持 `?days=90&course=...&date=...`，返回 `heatmap`、`stats`、`quizTrend`、`reasonBreakdown`、`courseFocus30d` |
| `POST /analytics/ai-diagnose` | AI 生成阶段性复盘诊断报告 | `{ days?: 90, courseCode?: string }` → 返回 `{ diagnosis, tutorStyle, model }` |
| `PUT /preferences`（扩展） | 新增 `openWorkbenchOnStart` 布尔开关 | `{ openWorkbenchOnStart?: boolean, ... }` |
| `GET /dock-summary`（扩展） | 透传 `openWorkbenchOnStart` 供启动判断 | 新增 `openWorkbenchOnStart: boolean` |

---

## 12. v1.5.0 规格：整套真题原卷库（模块 A）+ 刷卡快捷键与无损行内编辑/删除（模块 D）

> 版本目标：`v1.5.0` 在不增加外部运行时依赖的前提下，补齐两大高频闭环：
> 1. **模块 A（整套真题原卷库）**：把本地知识库中的真题文档（含 PDF 选页/照片/扫描件离线 OCR 入库后的文档）、粘贴纯文本或标准真题 JSON 卷解析并保存为结构化原卷，直接在「模拟测验」Tab 按真题原序实考、二刷/三刷并对比历次得分率；同时使用标准可分发 JSON Schema 为未来资料包留好扩展底座。
> 2. **模块 D（高频顺手度升级）**：卡片复习增加防误触键盘快捷键（`Space` 翻面、`→`/`N` 逐条揭示、`1-4` 评分、`L` 朗读），并在面板内支持背诵卡与错题本的无损行内编辑与二次确认删除（自动迁移或清理关联元数据，绝不破坏原 Markdown 结构）。

### 12.1 整套真题原卷库（`src/core/exam-papers.js`）

- **存储路径**：`<root>/.workbench/exam-papers/<paperId>.json`（每个真题卷独立原子文件，跨进程安全，路径严格受 `resolveSafePath` 与 `^[a-zA-Z0-9_-]{4,64}$` 校验约束，禁止路径穿越）。
- **标准真题卷 Schema（`schemaVersion: 1`）**：
  ```json
  {
    "schemaVersion": 1,
    "paperId": "ep_202404_00037_a1b2",
    "title": "2024年4月浙江自考《美学》真题",
    "courseCode": "00037",
    "courseName": "美学",
    "year": "2024.04",
    "durationMinutes": 150,
    "sourceType": "kb_doc | pasted_text | json_import",
    "sourceDocId": "可选，来自知识库时的 docId",
    "totalScore": 100,
    "items": [
      {
        "id": "q1",
        "section": "一、单项选择题",
        "type": "single | multi | judge | short | essay",
        "stem": "题干文本",
        "options": ["A. ...", "B. ..."],
        "answer": "A",
        "keyPoints": ["采分点1", "采分点2"],
        "explanation": "答案解析",
        "score": 2,
        "topic": "考点标签"
      }
    ],
    "createdAt": "ISO8601",
    "updatedAt": "ISO8601"
  }
  ```
- **安全与边界约束**：
  - 每套原卷题目数量 `1..80` 道，单题分值 `1..100` 整数；`title`/`courseCode`/`year` 为单行字符串（禁止控制字符）；
  - 导入 JSON 限制体积 `<= 2MB`，先解析为前端可视化预览草稿（允许逐题微调或删题），用户确认后再调用 `POST /exam-papers` 落盘；
  - `POST /exam-papers/parse` 支持 `{ source: 'kb_doc', docId }` 或 `{ source: 'pasted_text', rawText, courseCode, title?, year? }`：调用 DSH 宿主模型按严格 JSON Schema 拆解，**仅返回规范化草案 `draftPaper`，绝不直接落盘**；
  - 列表接口 `GET /exam-papers` 自动聚合 `quiz-history.json` 中 `source === 'exam_paper'` 且 `sourcePaperId === paper.paperId` 的历史作答记录，附加 `attemptCount`、`lastAccuracyPct`、`bestAccuracyPct`、`lastAttemptDate`。
- **与模拟测验引擎联动**：
  - `POST /quiz/generate` 扩展支持 `source: 'exam_paper'` + `examPaperId`，直接加载真题卷生成可作答 `paper`（完整保留原题顺序、大题分组、分值、建议时长与 `sourcePaperId`）；
  - 交卷、判分、错题入库、A4 仿真试卷导出与历史留痕 100% 复用既有 `quiz-engine.js` 管道。

### 12.2 背诵卡无损行内编辑与单卡删除（`src/core/cards-store.js`）

- **`updateCard(root, profile, { courseCode, cardId, tag?, question?, answer? })`**：
  - 在课程 `背诵卡.md` 文件锁内读取全量卡片，定位目标 `cardId`（找不到返回 `404 CARD_NOT_FOUND`）；
  - 校验新 `tag`/`question`/`answer` 合法性（`tag`/`question` 单行禁换行，`answer` 沿用既有 `serializeCardAnswer` 保留行安全转义）；
  - 若新 `question` 导致新 `cardId` 与其他已有卡片冲突，返回 `409 DUPLICATE_CARD`；
  - 无损重建目标卡片块（保留文件顶部标题与其余所有卡片内容），重解析校验卡片总数不变且内容精确匹配后原子写入 `背诵卡.md`；
  - 若 `question` 发生变化导致 `newCardId !== oldCardId`，在锁内自动将 `state.json` 中 `cards[oldCardId]`（SM-2 / FSRS 复习状态）无缝迁移至 `cards[newCardId]` 并删除旧键，确保复习进度零丢失。
- **`deleteCard(root, profile, { courseCode, cardId })`**：
  - 在锁内移除目标卡片块并验证剩余卡片总数精确减 1 后原子写入 `背诵卡.md`；
  - 同步清理 `state.json` 中对应的 `cards[cardId]` 元数据，返回 `{ deletedCardId, remainingCount }`。

### 12.3 错题本无损行内编辑与单条删除（`src/core/mistakes-store.js`）

- **`updateMistake(root, profile, mistakeId, patch)`**：
  - 支持更新 `topic`、`questionType`、`originalQuestion`、`reason`、`correctApproach`、`course`（均走严格单元格安全编码）；
  - 在 `错题本.md` 文件锁内仅替换目标行（精确按解析到的行号 `lineIndex` 定位，文件其余非表格标题、注释与待办列表逐字节保留）；
  - 原子写入后重新解析定位新记录 ID：若 `newId !== oldId`，自动在 `mistakes-meta.json` 锁内将旧 `status`、`reviewCount`、`lastReviewedAt`、`convertedCardId` 无缝迁移到 `newId` 并移除旧键。
- **`deleteMistake(root, profile, mistakeId)`**：
  - 在锁内精确删除目标表格行（保留表头与其他所有行及非表格区块），并同步清理 `mistakes-meta.json` 中对应覆盖记录。

### 12.4 刷卡键盘快捷键（`src/client.js`）

- 仅在「卡片复习」Tab 激活、且当前无模态/编辑态、且事件目标非输入元素（`INPUT`、`TEXTAREA`、`SELECT`、`isContentEditable`）且无 `Ctrl/Meta/Alt` 修饰键时生效：
  - `Space`：未翻面时翻面显示答案；已翻面且处于多点逐条揭示状态时直接全部展开；
  - `ArrowRight` / `KeyN`：未翻面时翻面；已翻面且有未揭示要点时逐条揭示下一条；
  - `Digit1` / `Digit2` / `Digit3` / `Digit4`：已翻面时分别触发评分 `1 (不会)` / `2 (模糊)` / `3 (记住了)` / `4 (很熟练)`；
  - `KeyL`：朗读当前题干（未翻面）或答案（已翻面），正在朗读时再按则停止。

### 12.5 v1.5.0 新增 HTTP API（`BASE = /api/zikao-workbench`）

| 方法与路径 | 用途 | 核心请求 / 响应 |
|---|---|---|
| `GET /exam-papers` | 获取真题原卷库列表（含已刷统计） | 可选 `?course=...`，返回 `{ items: [...] }` |
| `GET /exam-papers/detail` | 获取单套真题原卷详情 | 查询 `?paperId=...`，返回 `{ paper }` |
| `POST /exam-papers/parse` | 从知识库文档或粘贴纯文本 AI 解析真题草案 | `{ source: 'kb_doc'\|'pasted_text', docId?, rawText?, courseCode, title?, year? }` → 返回 `{ draftPaper, truncated, model }` |
| `POST /exam-papers/save` | 保存/导入标准真题原卷（支持预览微调后入库） | `{ paper, overwrite?: boolean }` → 返回 `201 { paper }` |
| `POST /exam-papers/delete` | 删除指定真题原卷 | `{ paperId }` → 返回 `{ deletedPaperId }` |
| `POST /cards/update` | 行内编辑单张背诵卡（含进度迁移） | `{ courseCode, cardId, tag?, question?, answer? }` → 返回 `{ card, migratedFrom? }` |
| `POST /cards/delete` | 删除单张背诵卡（同步清理复习进度） | `{ courseCode, cardId }` → 返回 `{ deletedCardId, remainingCount }` |
| `POST /mistakes/update` | 行内编辑单条错题（含元数据迁移） | `{ mistakeId, topic?, questionType?, originalQuestion?, myAnswer?, standardAnswer?, reason?, course? }` → 返回 `{ mistake, migratedFrom? }` |
| `POST /mistakes/delete` | 删除单条错题（同步清理/重映射元数据） | `{ mistakeId }` → 返回 `{ deletedMistakeId, remainingCount }` |
| `POST /quiz/generate`（扩展） | 新增 `source: 'exam_paper'` + `examPaperId` | 返回按真题原序生成的完整 `paper` |

---

## 13. v1.6.0 规格：可选外置本地 TTS 真人朗读 + AI 整套仿真大卷（20 / 28 题）

> 版本目标：`v1.6.0` 在继续保持零外部运行时依赖的前提下，解决两个真实高频痛点：
> 1. **可选外置本地 TTS 真人朗读（OpenAI 兼容 `POST /v1/audio/speech`）**：默认继续零配置浏览器原生语音；有真人播音腔需求的用户可在本地安装任意 OpenAI 兼容 TTS 服务（如 Kokoro-FastAPI、Edge-TTS 本地服务、Fish-Speech、CosyVoice、ChatTTS 等），配置后自动通过服务端安全代理流式朗读卡片与知识库，外置服务不可达时自动优雅提示并回退浏览器原生语音。
> 2. **AI 一键生成整套仿真大卷（`full20` / `exam28`）**：在「模拟测验」新增 20 题与 28 题标准全真大卷预设，后端自动拆分「客观题批次 + 主观题批次」两阶段调用宿主模型并合并校验（避免单次输出截断与重复考点），且支持将生成的仿真大卷一键存入真题/模拟卷库，便于二刷或导出 A4 装订线打印卷。

### 13.1 外置本地 TTS 配置与代理（`src/core/state-store.js`、`src/core/tts-proxy.js`）

- **偏好设置扩展（`preferences.ttsConfig`）**：
  ```json
  {
    "mode": "browser | external",
    "baseUrl": "http://127.0.0.1:8880/v1",
    "model": "kokoro",
    "voice": "zf_xiaoxiao",
    "apiKey": ""
  }
  ```
- **安全与防 SSRF 约束**：
  - `mode` 仅允许 `'browser'` 或 `'external'`（默认 `'browser'`）；
  - `baseUrl` 严格校验为合法 URL，且**仅允许**：
    - 本地回环地址：`http://127.0.0.1[:port]/...`、`http://localhost[:port]/...`、`http://[::1][:port]/...`；
    - 或加密公网地址：`https://...`（拒绝私有局域网 IP 段 `10.*`、`172.16-31.*`、`192.168.*`、`169.254.*` 以及 `file://` 等非 HTTP(S) 协议，防止 SSRF）；
  - `apiKey` 持久化于本地 `.workbench/state.json`，**所有读接口（`/overview`、`/preferences`）均脱敏返回 `{ ...ttsConfig, apiKey: '', hasApiKey: Boolean(raw.apiKey) }`**，前端不回显明文密钥（更新时若传 `apiKey: undefined` 保留原密钥，传 `clearApiKey: true` 清空密钥）。
- **代理合成引擎（`src/core/tts-proxy.js`）**：
  - `synthesizeExternalSpeech(ttsConfig, { text, speed = 1.0 })`：
    - 校验 `text`（非空，长度 `<= 1500` 字）与 `speed`（`0.5..2.0`）；
    - 使用 Node.js 原生 `fetch` 向 `${baseUrl.replace(/\/+$/, '')}/audio/speech` 发送标准 OpenAI TTS JSON（`{ model, input, voice, response_format: 'mp3', speed }`），设置 `20s` 超时（`AbortSignal.timeout`）并禁用重定向跟随（`redirect: 'error'` 防 SSRF 重定向绕过）；
    - 限制响应体积 `<= 8 MB`，返回 `{ audioBuffer, contentType }`。

### 13.2 AI 整套仿真大卷分批生成（`src/core/quiz-engine.js`、`src/api/routes.js`）

- **新增大卷预设（`QUIZ_PRESETS`）**：
  - `full20`：`全真模拟大卷 20 题（12单选 + 4多选 + 2名解 + 2简答 · 满分 66 分 · 建议 90 分钟）`
  - `exam28`：`自考标准全真卷 28 题（15单选 + 5多选 + 4名解 + 4简答 · 满分 105 分 · 建议 150 分钟）`
- **两阶段分批生成协议**：
  - 对 `full20` / `exam28`（总题数 >= 16），`POST /quiz/generate` 自动拆分为：
    1. **批次 1（客观题）**：生成全部单选 + 多选（严格校验客观题数量与选项字母合法性）；
    2. **批次 2（主观题）**：传入批次 1 已覆盖考点列表避免撞题，生成全部名词解释 + 简答；
  - 合并后统一分配连续唯一 `q_1..q_n` ID、计算 `totalScore`、附加 `durationMinutes`（`90` / `150`）返回。
- **一键存入卷库**：
  - 前端在答题页与结算页提供 **「💾 存入卷库」** 按钮（对非 `exam_paper` 来源的试卷显示），一键将当前试卷按标准真题卷 Schema 保存至 `.workbench/exam-papers/` 供后续二刷与 A4 打印。

### 13.3 v1.6.0 新增/扩展 HTTP API（`BASE = /api/zikao-workbench`）

| 方法与路径 | 用途 | 核心请求 / 响应 |
|---|---|---|
| `POST /tts/speak` | 代理外置本地/云端 OpenAI 兼容 TTS 合成语音 | `{ text, speed?, overrideConfig? }` → 返回 `audio/mpeg`（或对应 `audio/*`）二进制流 |
| `PUT /preferences`（扩展） | 新增 `ttsConfig` 配置项（含 `clearApiKey`） | 返回脱敏后的 `preferences`（含 `ttsConfig.hasApiKey`） |
| `POST /quiz/generate`（扩展） | 支持 `preset: 'full20' \| 'exam28'` 两阶段分批生成 | 返回完整 20/28 题 `paper`（含 `durationMinutes`） |

---

## 14. v2.0.0 规格：「🎓 课程精讲」考纲分级交互式微课学习舱

> 版本目标：`v2.0.0` 补齐整个学习闭环最前端的「学懂新课与深度理解」环节（产品交互启发自 MIT 开源项目 `Kaiji-Z/LookatStudy`，需在 `README.md` 底部增设「致谢 / Inspiration」栏目）。
> 核心特色：**紧贴考纲分级权重（精讲 vs 略讲）**、**微步闯关精讲**、**随堂小测 / 费曼复述点评**、**上下文追问**、**语音边听边学**与**学完一键拆卡/记错题闭环**。

### 14.1 跨考试通用的考纲分级权重模型（`depthTier`）

后端自动检索当前科目在本地知识库（`06-资料/`）中 `docType === 'syllabus'` 的考纲文档（也允许用户显式指定 `syllabusDocId`），将不同考试大纲的能力层次统一映射为 3 级讲解深度：

| `depthTier` | 展示徽章 | 自考对应 | 考研对应 | 考公对应 | 法考/职业资格对应 | 微课生成与篇幅策略 |
|---|---|---|---|---|---|---|
| `core` | `🔥 核心精讲` | 综合应用 / 简单应用 | 掌握 | 核心母题 / 综合申发 | 核心必考 / 案例综合 | **深度精讲**：生活类比 + 完整采分点 + 易混概念对比表（`contrastTable`）+ 随堂检验题 + 费曼提示 |
| `understand` | `📘 理解辨析` | 领会 | 理解 | 逻辑与方法应用 | 法理理解 / 体系辨析 | **适中讲解**：直觉解释 + 核心辨析要点 + 随堂检验题 |
| `skim` | `⚡ 知会略讲` | 识记（次要）/ 了解 | 了解 | 常识应知应会 | 熟悉 / 了解型考点 | **一分钟速览**：严格精简（2~3 句定位 + 1~2 个选择关键词），**不展开长篇大论**，不强制复杂对比表 |

- 若当前科目尚无 `syllabus` 分类文档，模型依据通用考频与题型规律自动推断 `depthTier` 与 `syllabusLevel`，前端展示轻量提示引导用户上传考纲以获得更精准的精讲/略讲权重。

### 14.2 微课数据契约与本地存储（`src/core/lessons-store.js`）

- **存储路径**：`<root>/.workbench/lessons/<lessonId>.json`（每个微课独立原子文件，`lessonId` 严格校验 `^[a-zA-Z0-9_-]{4,64}$`，禁止路径穿越与符号链接；删除与保存共享同路径文件锁）。
- **标准微课 Schema（`schemaVersion: 1`）**：
  ```json
  {
    "schemaVersion": 1,
    "lessonId": "ls_00037_a1b2c3",
    "title": "美学第三章：审美形态（优美与崇高）",
    "courseCode": "00037",
    "courseName": "美学",
    "sourceType": "kb_doc | topic | weakest",
    "sourceDocId": "可选，来源讲义 docId",
    "syllabusDocId": "可选，命中的考纲 docId",
    "syllabusAware": true,
    "overviewMap": "本课整体知识脉络（纯文本缩进树或 Mermaid 文本概要）",
    "units": [
      {
        "unitId": "u_1",
        "title": "优美的本质与审美特征",
        "depthTier": "core | understand | skim",
        "syllabusLevel": "领会 / 掌握 / 了解",
        "intuition": "大白话生活类比（先秒懂）",
        "examPoints": ["教材标准采分点 1", "教材标准采分点 2"],
        "contrastTable": [
          { "dimension": "情感体验", "left": "优美：和谐静穆的单纯快感", "right": "崇高：由痛感转化而来的壮美快感" }
        ],
        "checkQuestion": {
          "type": "single | short",
          "stem": "随堂检验题干",
          "options": ["A. ...", "B. ...", "C. ...", "D. ..."],
          "answer": "A",
          "explanation": "解析"
        },
        "feynmanPrompt": "用 1~2 句自己的话解释：为什么优美给人静穆和谐感？",
        "completed": false,
        "feynmanFeedback": "",
        "qaHistory": [
          { "role": "user", "text": "能换个日常例子吗？", "createdAt": "ISO8601" },
          { "role": "assistant", "text": "...", "createdAt": "ISO8601" }
        ]
      }
    ],
    "createdAt": "ISO8601",
    "updatedAt": "ISO8601"
  }
  ```
- **边界与安全约束**：
  - 每套微课包含 `1..8` 个微步小节（`units`），`title` / `courseCode` / `syllabusLevel` 为单行字符串（禁换行及控制字符）；
  - `qaHistory` 单节上限保留最近 `20` 条对话，防止文件无限膨胀；
  - 读取与列表保留原 `updatedAt` 且校验文件名与内部 `lessonId` 一致；
  - 提示词构造对来自知识库文档、考纲文档与用户追问的不可信文本使用随机 nonce 分隔符隔离防提示词注入。

### 14.3 核心交互能力

1. **生成考纲感知微课（`POST /lessons/generate`）**：
   - 支持 `{ source: 'kb_doc', courseCode, docId, syllabusDocId? }` 或 `{ source: 'topic' | 'weakest', courseCode, topic, syllabusDocId? }`；
   - 自动读取同科 `syllabus` 文档（若未指定则取最新一篇，截断上限 8000 字）+ 来源讲义（上限 14000 字）+ 当前 `tutorStyle`；
   - 调用宿主模型生成结构化微课 JSON，经 `parseAiLessonJson` 严格校验后原子落盘并返回 `{ lesson, syllabusUsed, model }`。
2. **随堂费曼复述点评（`POST /lessons/feynman`）**：
   - 提交 `{ lessonId, unitId, explanation }`，结合本节 `examPoints` 与当前 `tutorStyle` 让 AI 给出精准点评（指出答对点、遗漏采分点与易混提醒，给出 `passed: boolean` 与改进建议），并持久化至该小节的 `feynmanFeedback`（若 `passed: true` 可自动标记 `completed: true`）。
3. **本节上下文追问（`POST /lessons/ask`）**：
   - 提交 `{ lessonId, unitId, question, quickAction?: 'simpler_example' | 'exam_trick' | 'custom' }`，携带本节知识点与最近 6 条 `qaHistory` 向宿主模型追问，并将问答持久化至 `qaHistory`。
4. **标记小节完成（`POST /lessons/progress`）**：
   - 提交 `{ lessonId, unitId, completed: boolean }`，原子更新进度。
5. **学完一键闭环**：
   - 前端在每节微课底部提供：
     - **「🔊 朗读本节精讲」**（直接复用 v1.6.0 统一朗读引擎，支持浏览器原生与外置本地真人 TTS）；
     - **「✨ 本节采分点一键拆卡入库」**（调用现有 `POST /ai/split-cards` 将本节 `examPoints` 拆为原子背诵卡写入对应科目 `背诵卡.md`）；
     - 随堂检验题答错时可一键 **「记入错题本」**（调用现有 `POST /mistakes/create`）。

### 14.4 v2.0.0 新增 HTTP API（`BASE = /api/zikao-workbench`，严格静态路径）

| 方法与路径 | 用途 | 核心请求 / 响应 |
|---|---|---|
| `GET /lessons` | 获取微课列表（含进度与考纲感知标记） | 可选 `?course=...`，返回 `{ items, warnings }` |
| `GET /lessons/detail` | 获取单套微课完整内容 | 查询 `?lessonId=...`，返回 `{ lesson }` |
| `POST /lessons/generate` | 生成考纲分级交互式微课并落盘 | `{ source, courseCode, docId?, topic?, syllabusDocId? }` → 返回 `201 { lesson, syllabusUsed, model }` |
| `POST /lessons/progress` | 更新小节完成状态 | `{ lessonId, unitId, completed }` → 返回 `{ lesson }` |
| `POST /lessons/feynman` | 提交费曼复述并获取 AI 采分点点评 | `{ lessonId, unitId, explanation }` → 返回 `{ feedback, passed, lesson, model }` |
| `POST /lessons/ask` | 本节微课上下文追问 / 换个例子 / 真题考法 | `{ lessonId, unitId, question?, quickAction? }` → 返回 `{ answer, lesson, model }` |
| `POST /lessons/delete` | 删除指定微课 | `{ lessonId }` → 返回 `{ deletedLessonId }` |

### 14.5 前端导航与联动（`src/client.js`）

- 顶部 Tab 栏新增 **「🎓 课程精讲」**（位于「今日驾驶舱」与「卡片复习」之间，形成「学新课 → 刷卡 → 错题 → 测验 → 知识库 → 复盘」完整学习链路）；
- 「本地知识库」文档详情页新增 **「🎓 生成考纲微课精讲」** 按钮，「今日驾驶舱」木桶短板 Top 5 每行新增 **「🎓 微课重学」** 按钮，均一键跳转「课程精讲」Tab 并带入对应讲义/考点；
- `README.md` 新增 `v2.0.0` 特性说明，并在文末增设 **「致谢 / Inspiration」** 栏目致谢 MIT 开源项目 `Kaiji-Z/LookatStudy`。
