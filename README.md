# DSH 学习工作台（`dsh-study-workbench`）

一款基于 **DeepSeek Harness（DSH / Cordis）** 打造的本地优先、零外部依赖（纯 Node.js + DSH 宿主 React）的个人学习与备考工作台插件（适用于自考、考研、考公、各类职业资格证等系统化自学场景）。

所有笔记、背诵卡与错题均以标准 Markdown / JSON 存储在本地学习区（天然兼容 Obsidian 与 Git 备份），同时直连 DSH 内置大模型，实现从每日计划、原子卡片复习到错题变式练习的完整学习闭环。

---

## 核心特性

1. **今日驾驶舱 + 专注计时打卡 + 加班保底模式**
   - 自动计算当前周次、考试倒计时、本周完成率与跨周/月/年连续打卡天数；
   - 一键切换**「加班日 30 分钟保底模式」**，适合上班族在加班日不断档；
   - 跨 Tab 保持计时的番茄钟（25 分钟自动单次上报）与正计时器；
   - 一键复制标准化自考助教指令（五段式讲考点 / 出 3 题采分点验收 / 错题回炉 / 周日复盘）。

2. **内置 SM-2 / FSRS 双引擎原子卡片复习器**
   - 直接双向同步各科 `背诵卡.md`（标准 `## 标签` + `Q:` + `A:` 格式），改答案不丢复习进度；
   - 支持 **经典 SM-2** 与 **轻量 FSRS（稳定度 S / 难度 D，90% 目标保留率）** 双引擎随时切换；
   - 多点长卡支持**逐条揭示要点**，新增卡片内置单考点防膨胀提示与连续录卡；
   - **AI 一键拆卡直连入库**：粘贴教材/考纲段落，直连 DSH 内置模型自动拆成一卡一考点的原子短卡并去重入库（零复制粘贴）。

3. **错题本交互流转 + 同类变式题 + 可打印错题卷**
   - 无损兼容 8 列 Markdown 表格（支持完整「原始题目 + 选项」，追加时绝不破坏原有标题与待办列表）；
   - 按科目、题型、掌握状态（待复盘 / 重做中 / 已掌握）与关键词多维筛选，支持一键转为背诵卡；
   - **AI 直接出 2 道同类变式题**：直连 DSH 内置模型生成结构化变式题，每题独立折叠参考答案与采分点解析；
   - **一键导出打印**：支持「打印重做卷（隐藏答案）」与「导出解析 PDF」（浏览器 `Cmd+P` 即可存 PDF）。

4. **本地知识库 + 跨平台拍照/扫描 PDF 识图（v1.1 新增）**
   - 支持在 Windows / macOS / Linux 全平台直接拖入书页照片（JPG/PNG/WebP）、`Ctrl/Cmd+V` 粘贴截图、选择扫描版 PDF 页码范围或导入 `.md/.txt` 讲义；
   - 默认通过全平台浏览器离线 OCR 提取中文文字，再由 DSH 内置 AI 自动校对错别字并排版为标准 Markdown 存入 `06-资料/<科目>/`（也支持实验性 AI 视觉直连）；
   - 内置按科目筛选、全文关键词检索与在线微调保存，每篇知识库文档均可一键 **AI 提炼采分点框架**、**AI 拆成原子背诵卡入库**、**AI 按本节原文出 3 道自测题**。

5. **全配置化考期看板 & AI CLI 闭环**
   - 专业、科目、每周课表、加班保底规则与时间窗全部由 `.workbench/study-profile.json` 驱动，代码零硬编码；
   - 内置可视化每周课表编辑器与时间窗增删改；
   - 提供 `bin/zikao-cli.mjs` 供 DSH Agent / 终端直接调用（`overview` / `add-mistake` / `add-card` / `checkin`），配合跨进程文件锁保证多端并发写入零数据丢失。

---

## 快速体验（100% 纯净独立 DSH 沙盒）

无需改动你的日常 DSH 配置，一键在隔离沙盒中启动纯净 DSH Web UI 体验全部功能：

```bash
npm run sandbox
```

脚本会自动：
1. 在 `.dsh-sandbox/` 初始化零多余插件的纯净 Profile `zikao-clean`；
2. 以 `link:` 方式挂载 `@local/zikao-workbench`；
3. 使用隔离学习区 `.sandbox-study/` 在 `http://127.0.0.1:3456` 启动 Web UI（控制台会打印带 token 的访问链接）。

---

## 安装到日常 DSH 环境

```bash
# 将本插件安装到指定 DSH Profile（例如 desktop）
dsh plugin --profile desktop add "file:/path/to/zikao-workbench"
```

在 DSH 插件配置中将 `config.root` 指向你的学习区根目录（或设置环境变量 `ZIKAO_WORKBENCH_ROOT`）：

```yaml
- id: zikao-workbench
  config:
    root: '/path/to/your-study-workspace'
```

> 本插件与旧版 `@local/study-dashboard` 路由前缀（`/api/zikao-workbench/*`）、面板 ID、CSS 前缀（`zw-`）与状态目录（`.workbench/`）完全隔离，可和平并存。

---

## 自定义专业与考期模板

参考 `templates/zhejiang-chinese-202704.profile.json`，按你的省份、专业与科目修改后，通过工作台初始化接口或直接放入 `<your-study-workspace>/.workbench/study-profile.json` 即可。

---

## 开发与测试

要求 Node.js `>= 20`，零第三方运行时依赖：

```bash
# 语法校验
npm run check

# 运行全部 22 项单元测试与集成测试（均在 os.tmpdir() 隔离夹具中运行）
npm test
```

## License

[MIT](./LICENSE)
