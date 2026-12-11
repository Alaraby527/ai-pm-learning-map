# AI 产品经理学习地图

**六关闯关地图 · 197 篇知识库全文 · 间隔重复练习场**——纯静态页面，打开即用，学习进度存本机浏览器。

**在线使用 → <https://alaraby527.github.io/ai-pm-learning-map/>**
（需先启用一次：仓库 Settings → Pages → Source 选 **GitHub Actions**，之后每次推送到 main 自动部署）

[![Validate & Rebuild](https://github.com/Alaraby527/ai-pm-learning-map/actions/workflows/validate.yml/badge.svg)](https://github.com/Alaraby527/ai-pm-learning-map/actions/workflows/validate.yml)
[![Deploy Pages](https://github.com/Alaraby527/ai-pm-learning-map/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/Alaraby527/ai-pm-learning-map/actions/workflows/deploy-pages.yml)
![内容许可](https://img.shields.io/badge/%E5%86%85%E5%AE%B9-CC%20BY--NC--SA%204.0-orange)

| 闯关地图 | 资料库 | 练习场 |
|---|---|---|
| ![闯关地图](docs/screenshots/map.png) | ![资料库](docs/screenshots/library.png) | ![练习场](docs/screenshots/practice.png) |

**里面有什么**

- **闯关地图**：六关蛇形路线（定位 → 技术认知 → 产品定义 → 生产交付 → 体验手艺 → 求职落地），31 个模块逐步解锁，模块勾选联动进度、徽章与连线
- **资料库**：AIPM-Wiki 197 篇全文站内阅读（逐篇署名，CC BY-NC-SA 4.0）、方法论笔记 15 篇、12 周计划 84 个每日任务、面试题库 20 题、能力自测 15 题、知识卡 10 张
- **练习场**：41 张复习卡（检索练习 + Leitner 间隔重复，1→2→4→7→15→30 天）、15 道情境判断题、费曼练习
- **数据工具**：`data/curriculum.json` 唯一真相来源，派生 HTML / MD / Excel / CSV / JSON / JSONL / Mermaid / OPML 与只读 API

> 设计原则：所有产物都是数据集的投影，改数据 → 重新生成 → 全端同步，不存在「改了网页忘了改 CSV」。

## 许可

- 代码：[MIT](LICENSE)
- 知识库内容：[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh)（来自 archlizheng/AIPM-Wiki，非商业使用需署名，详见 [LICENSE](LICENSE) 内容许可一节）

---

## 快速开始（本地开发）

```bash
# 1. 生成全部产物（HTML / MD / CSV / JSON / JSONL / Mermaid / OPML）
node build/build.mjs

# 2. 生成 Excel 工作簿（需要 openpyxl）
python3 build/build_xlsx.py

# 3. 校验数据完整性（+ 全部 182 条链接可达性）
node build/validate.mjs --links

# 4. 本地起服务，浏览器打开 http://127.0.0.1:8787
node build/server.mjs

# 5. 开始学习并记录进度
node cli/cli.mjs start route-12w     # 选定路线
node cli/cli.mjs next                # 下一步该学什么
node cli/cli.mjs done 0 1            # 标记第 0 关第 1 模块完成
node cli/cli.mjs progress            # 查看进度

# 6. 查询
node cli/cli.mjs stage 2             # 第 2 关详情
node cli/cli.mjs search 评测          # 全库搜索
```

依赖：Node ≥ 18（零第三方依赖）、Python 3 + openpyxl（仅 Excel 需要）。

---

## 目录结构

```
ai-pm-learning-map/
├── data/
│   └── curriculum.json        ★ 唯一数据源（手改这里）
├── build/
│   ├── seed.mjs               数据初始化（从早期 HTML 迁移用，日常不需要）
│   ├── validate.mjs           结构 + 链接校验
│   ├── build.mjs              生成 8 种文本产物
│   ├── build_xlsx.py          生成 Excel 工作簿
│   ├── server.mjs             零依赖只读 API
│   ├── report.mjs             数据健康报告（可含链接检查）
│   ├── progress.mjs           学习进度存储与计算
│   ├── test_progress.mjs      进度逻辑回归测试（45 项）
│   ├── verify_outputs.py      产物交叉校验
│   └── template.css           HTML 样式模板
├── cli/
│   └── cli.mjs                命令行工具（查询 + 进度）
├── .github/workflows/
│   ├── validate.yml           push 时校验 + 构建
│   └── weekly-report.yml      每周链接健康检查
├── .state/                    学习进度（本地，已 gitignore）
├── dist/                      所有产物（可随时删除重建）
└── package.json
```

---

## 数据模型

```jsonc
{
  "meta":    { /* 版本、schema、核验日、统计 */ },
  "sources": [ /* 5 个来源仓库：标记、规模、协议、定位 */ ],
  "stages":  [ /* 6 个能力关卡 → modules → resources 引用 */ ],
  "crossCutting": [ /* 5 个横向专题 → items */ ],
  "routes":  [ /* 3 条推荐路线 → weeks */ ],
  "resources": [ /* 182 条资源：id、来源、URL、标签、类型、核验状态 */ ]
}
```

关键设计：

| 设计 | 原因 |
|---|---|
| **资源与位置分离** | `resources` 存 URL 与标签，`stages`/`crossCutting` 只存 `resourceId` 引用。同一条资源可被多处引用而不重复登记。 |
| **ID 稳定** | `res-001`…`res-182`、`stage-2`、`mod-2-2`、`cross-a`、`route-12w`，可长期引用，不随排序变化。 |
| **`meta.stats` 自校验** | 声明值与实际值不一致时 `validate.mjs` 直接报错，防止统计信息说谎。 |
| **`verifiedAt` 字段** | 记录链接核验日。带日期的数据才敢当事实用。 |
| **`schemaVersion`** | 供下游消费者判断兼容性。 |

---

## 产物一览

`node build/build.mjs` 一次生成：

| 文件 | 用途 | 谁会用 |
|---|---|---|
| `dist/index.html` | 可视化学习地图，单文件零依赖，支持按来源筛选，移动端适配 | 浏览器直接打开、分享、部署到静态托管 |
| `dist/learning-map.md` | 完整 Markdown 文档，含全部链接 | GitHub / Notion / Obsidian / 语雀 |
| `dist/learning-map.xlsx` | 6 个工作表，带格式、表格对象、超链接、筛选 | Excel / WPS / Numbers / Google Sheets |
| `dist/resources.csv` | 182 行资源明细，带 BOM（Excel 不乱码） | 数据分析、导入数据库、二次处理 |
| `dist/stages.csv` | 6 行关卡汇总 | 快速总览 |
| `dist/curriculum.json` | 完整数据集 | 自建前端、脚本消费 |
| `dist/curriculum.min.json` | 精简版（去掉冗余字段） | 前端加载、移动端 |
| `dist/resources.jsonl` | 每行一条资源，含反向索引 `parents` | 管道处理、向量库导入、grep |
| `dist/map.mmd` | Mermaid 流程图 | GitHub README、Notion、Obsidian |
| `dist/map.opml` | 大纲格式 | 导入 XMind / OmniOutliner / 幕布 |

---

## API

```bash
node build/server.mjs              # http://127.0.0.1:8787
node build/server.mjs --port 9000
node build/server.mjs --host 0.0.0.0   # 局域网，方便手机端调试
```

全部端点开启 CORS，任何前端/移动端/脚本可直接消费。

| 端点 | 说明 |
|---|---|
| `GET /` | 学习地图 HTML |
| `GET /api/meta` | 元信息与统计 |
| `GET /api/sources` | 来源列表 |
| `GET /api/stages` | 全部关卡（含模块与资源引用） |
| `GET /api/stages/:order` | 单个关卡（0–5） |
| `GET /api/cross-cutting` | 横向专题 |
| `GET /api/routes` | 推荐路线 |
| `GET /api/resources` | 全部资源（含上下文） |
| `GET /api/resources?source=xue` | 按来源过滤 |
| `GET /api/resources?kind=cross` | 按类型过滤（stage / cross） |
| `GET /api/resources?q=评测` | 关键词过滤 |
| `GET /api/search?q=评测` | 搜索（语义更明确） |
| `GET /api/curriculum` | 完整数据集 |
| `GET /resources.csv` 等 | 静态产物直出 |
| `GET /health` | 健康检查 |

示例：

```bash
curl http://127.0.0.1:8787/api/search?q=评测
curl "http://127.0.0.1:8787/api/resources?source=wei&stage=2"
```

---

## CLI

```bash
node cli/cli.mjs                       # 概览
node cli/cli.mjs stages                # 所有关卡
node cli/cli.mjs stage 2               # 第 2 关详情
node cli/cli.mjs open 2 2              # 第 2 关第 2 模块的所有链接
node cli/cli.mjs next 2 3              # 当前模块的下一步
node cli/cli.mjs search 评测            # 全库搜索
node cli/cli.mjs source wei            # 某来源全部资源
node cli/cli.mjs route route-12w       # 推荐路线
node cli/cli.mjs stats                 # 来源分布条形图
node cli/cli.mjs export md             # 导出到 stdout

# 所有查询都支持 --json
node cli/cli.mjs stage 2 --json | jq '.modules[].title'
```

`--json` 让 CLI 可以被脚本直接消费：

```bash
# 把所有第 3 关的链接抓成待读列表
node cli/cli.mjs stage 3 --json | jq -r '.modules[].resources[].url'
```

---

## 教学内容（核心）

**这是本项目最重要的部分。** 每个模块都包含四层真实内容，而不是只有一个外部链接：

| 层次 | 作用 | 量级 |
|---|---|---|
| **核心结论** | 一句话说清这个模块最重要的一件事 | 30–60 字 |
| **正文要点** | 2–4 段解释「为什么」和「怎么做」 | 200–400 字 |
| **具体例子** | 一个能想象出画面的真实场景 | 60–120 字 |
| **常见误区** | 大多数人会踩的坑 | 30–50 字 |

31 个模块共 **14267 字**，平均每模块 460 字。

内容存在 `data/content/modules.json`，与课程结构（`curriculum.json`）分离：

```jsonc
{
  "modules": {
    "mod-2-2": {
      "core": "没有评测集就没有迭代……",
      "body": ["评测集用例有四个来源……", "覆盖度配比的实用原则……", "…"],
      "example": "从零建一个客服评测集：先从线上日志抽 100 条……",
      "pitfall": "用自己造的少量用例自我验证，看着都对，上线后一片狼藉。"
    }
  }
}
```

**校验器会强制检查内容密度**，防止退化：

- 每个模块必须有 `core` / `body` / `example` / `pitfall` 四个字段
- `body` 至少 2 段
- 总字数 < 200 字直接报错（`E_CONTENT_THIN`）
- 内容表不能有课程中不存在的模块（防孤儿数据）

内容同时输出到：HTML（直接展示）、Markdown（完整正文）、Excel（「教学内容」工作表）。

---

## 成就徽章

10 个徽章，通关自动解锁，存 `localStorage`：

| 徽章 | 条件 |
|---|---|
| 🚀 启程 | 完成第一个模块 |
| 🧭 认清方向 | 通过第 0 关 |
| 🔧 听得懂 | 通过第 1 关 |
| 📏 评测集建造者 | 通过第 2 关（分水岭，稀有） |
| ⚙️ 上线者 | 通过第 3 关 |
| ✨ 手艺 | 通过第 4 关 |
| 🎯 落地 | 通过第 5 关 |
| 🌗 过半 | 完成 50% 模块 |
| 🏆 通关 | 完成全部 31 个模块（稀有） |
| 🩺 知己 | 完成水平测试 |

未获得的徽章呈灰度，获得后点亮并有 toast 提示。

---

## 移动端适配

- **地图竖排**：宽度 < 620px 时，蛇形路线自动切换为垂直卡片列表，连线隐藏，模块小站仍挂在每关下面
- 徽章墙网格自动收窄
- 模块正文、测试题、弹窗均做了响应式处理

---

## 水平测试与闯关地图

### 界面范式

主界面是一张**可交互的学习地图**，不是列表：

```
        ┌──────────────────────────────────────────────┐
        │  先做一次水平测试（12 题 / 12 分钟 / 5 维度）  │
        └──────────────────────────────────────────────┘
                            ↓
   ⓪定位 ──→ ①技术 ──→ ②定义 ─┐
                                  │（右侧折返）
   ⑤求职 ←── ④手艺 ←── ③交付 ─┘
```

- **蛇形路线**（参考 Datawhale 学习路线）：2 行 × 3 站，第 1 行向右、右侧折返、第 2 行向左；大圆圈是关卡，下面挂本关的模块小站，点小站直达对应内容；节点状态四色区分，连线按进度逐段变绿
- **逐步闯关**：只有前一关完成后才解锁下一关，锁定节点点击会说明还差什么
- **点击节点**：弹出卡片，显示目标能力、模块清单、每条资源链接，可就地勾选完成
- **进度联动**：完成一关 → 下一关自动解锁并成为"当前"，顶部进度条实时更新

### 前置水平测试

12 道诊断题覆盖 5 个维度，**不是考试而是体检**：

| 维度 | 对应关卡 | 诊断什么 |
|---|---|---|
| 技术认知 | 第 1 关 | 概率采样、Prompt 注入、RAG/微调边界 |
| 产品定义 | 第 2 关 | 把模糊需求变成可验收标准、评测集、成本 |
| 生产交付 | 第 3 关 | 不重不漏不静默、权限分级 |
| 体验手艺 | 第 4 关 | 留存归因、信任校准 |
| 定位求职 | 第 5 关 | 岗位判断、面试表达 |

每题带**逐项反馈**（选错会告诉你为什么错、正确理解是什么、考察点是什么），不只是判对错。

### 用测试结果决定路线

评分按维度独立计算，映射到四档：

| 得分 | 等级 | 动作 |
|---|---|---|
| ≥85% | 已具备 | **跳过**该关 |
| 60–84% | 基本够用 | 快速过一遍 |
| 40–59% | 需要加强 | 完整学习 |
| <40% | 明显短板 | **优先投入** |

**起始关规则**：

- 从第一个未达标的关开始
- 技术认知明显短板（<40%）→ 退到第 0 关，先想清楚方向
- 五项全达标 → 直接进第 4 关（测试未覆盖、最拉开差距的部分）
- 应用结果时，**起点之前的关卡一并标记通过**，避免出现"第 0 关未完成但第 2 关已解锁"的断层

CLI 用法：

```bash
node cli/cli.mjs test start          # 查看题目与用法
node cli/cli.mjs test questions      # 列出全部 12 题
node cli/cli.mjs test answer 1 b     # 逐题作答
node cli/cli.mjs test result         # 看诊断报告
node cli/cli.mjs test apply          # 应用结果，重排解锁
node cli/cli.mjs map                 # 查看地图与解锁状态
```

`map` 输出示例：

```
  ● 第 0 关  定位         已通过
     │
  ◉ 第 1 关  技术认知       当前
     │
  · 第 2 关  产品定义       未解锁 🔒
```

### 数据在哪

测试题库是独立数据文件 `data/placement.json`，与课程内容分离：

- 改题目 / 加维度 / 调阈值 → 只改这个文件，重新 build
- 校验器会检查：题号唯一、选项唯一、每题必有正确答案、每个维度至少 2 题、每个关卡（除第 0 关）都有对应维度覆盖
- 蛇形路线按顺序自动排布（2 行 × 3 站，关卡数不是 6 时 `renderRoute` 会报错提醒），解锁规则在 `stages[].unlock`

---

## 学习进度追踪

进度是**用户状态**，与课程内容彻底分离 —— 课程更新、重新生成产物都不会丢失进度；进度文件也不进版本库（`.gitignore` 已排除 `.state/`）。

### 两个端，同一套语义

| 端 | 存储 | 适合 |
|---|---|---|
| HTML | 浏览器 `localStorage` | 边看边勾，带进度条与视觉反馈 |
| CLI | `.state/progress.json` | 终端操作，可脚本化，可备份 |

两端进度**互不同步**（浏览器沙箱与文件系统隔离），但都支持导出/导入 JSON，可手工迁移。

### CLI 用法

```bash
node cli/cli.mjs start                  # 查看可选路线
node cli/cli.mjs start route-12w        # 设定当前路线
node cli/cli.mjs progress               # 进度总览（别名 p）
node cli/cli.mjs next                   # 下一步该学什么（沿当前路线推进）
node cli/cli.mjs done 2                 # 标记整个第 2 关完成
node cli/cli.mjs done 2 3               # 只标记第 2 关第 3 模块
node cli/cli.mjs undo 2 3               # 取消
node cli/cli.mjs reset                  # 预览将清空多少
node cli/cli.mjs reset --yes            # 确认清空

# 脚本消费
node cli/cli.mjs progress --json | jq '.summary.percent'
node cli/cli.mjs next --json | jq -r '.links[].url'
```

`progress` 输出示例：

```
  学习进度

  ▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░░░  35%  11/31 模块 · 1/6 关完成
  当前路线: 十二周系统  20%

     0  定位         ▓▓▓▓▓▓▓▓▓▓▓▓ 100%  4/4
     1  技术认知       ▓▓▓▓▓▓▓░░░░░  58%  3/6
     2  产品定义       ░░░░░░░░░░░░   0%  0/5
     ...
```

### HTML 端

打开 `dist/index.html`，每个模块卡片右侧有勾选框：

- 点一下标记完成，卡片变灰划线，顶部进度条与各关进度实时更新
- 进度存在浏览器 `localStorage`，刷新/关闭不丢
- 支持**导出 / 导入 / 重置**三个按钮（右上角），换设备或备份用

### 进度粒度

四种粒度都支持，且会自动联动：

| 操作 | 效果 |
|---|---|
| 勾选**模块** | 其下全部资源一并标记完成 |
| 逐条勾选**资源** | 全部完成后模块自动完成 |
| 标记**整关** | 其下全部模块与资源完成 |
| 取消任一子项 | 上级自动回退（不会出现「关已完成但模块未完成」的矛盾状态） |

进度计算以**模块**为最小完成单位（因为验收标准是按模块给的），资源勾选用于更细的自我管理。

### 存储格式

```jsonc
{
  "schemaVersion": "1.0",
  "createdAt": "2026-...",
  "updatedAt": "2026-...",
  "activeRoute": "route-12w",
  "items": {
    "mod-2-2": { "done": true, "at": "2026-..." },
    "res-065": { "done": true, "at": "2026-..." }
  }
}
```

写入使用**临时文件 + rename 原子替换**，中途中断不会损坏。文件若损坏，会自动备份为 `.corrupt-<时间戳>` 并重置，不会阻塞使用。

---

## 自动化

`.github/workflows/` 下两个工作流：

| 工作流 | 触发 | 做什么 |
|---|---|---|
| `validate.yml` | push / PR / 每周一 / 手动 | 数据校验 → 构建全部产物 → 产物交叉校验；定时任务额外跑链接检查 |
| `weekly-report.yml` | 每周一 / 手动 | 生成健康报告（含 182 条链接检查），有失效链接时自动开 Issue |

本地等价命令：

```bash
npm run report:links              # 生成含链接检查的报告
node build/report.mjs --out report.md
```

报告含规模统计、来源分布、**时效预警**（来源超 90 天未更新、整体核验超 60 天会告警）与失效链接清单。

---

## 校验

两层校验，职责不同：

```bash
node build/validate.mjs            # ① 数据层：结构、唯一性、引用完整性、统计一致性
node build/validate.mjs --links    #   额外校验 182 条链接 HTTP 状态
python3 build/verify_outputs.py    # ② 产物层：所有 dist 产物与数据源是否一致
npm test                           # 两层一起跑
```

### 两个必须区分口径

这是本项目最容易误判的地方，数据里显式区分：

| 口径 | 字段 | 值 | 含义 |
|---|---|---|---|
| **唯一资源** | `stats.resources` | 182 | 数据表里的资源条目数 = 唯一 URL 数 |
| **引用次数** | `stats.references` | 186 | 资源被放置到关卡/专题的次数 |

差额 4 条是**被复用的资源** —— 同一条资源出现在多个位置，例如「信任校准」同时在第 2 关「写 AI PRD」和第 4 关「信任校准」下。

因此各产物的行数天然不同，不是 bug：

- `curriculum.json` / `resources.jsonl` → **182**（唯一条目）
- `resources.csv` / `.md` / `.html` / `.opml` / `.xlsx` → **186**（放置实例）

`verify_outputs.py` 按这两个口径分别校验，并会用无头 Chrome 渲染 HTML 后再数一遍（因为 HTML 的链接是 JS 运行时生成的，静态文件里没有 `href`）。

校验覆盖：

- 顶层字段完整性、ID 唯一性
- 所有 `resourceId` / `refs` 引用必须指向存在的实体（防悬空引用）
- 资源 URL 去重（防同一链接重复登记）
- 每个来源都有内容、每条资源都被引用（防孤儿数据）
- `meta.stats` 与实际情况一致（防统计失真）
- 路线 `refs` 必须指向真实的关卡/模块/专题
- `--links` 并发校验全部链接可达性

---

## 数据怎么维护

**改内容**：直接编辑 `data/curriculum.json`，然后 `node build/build.mjs`。

**加一条资源**：

1. 在 `resources` 数组追加 `{ "id": "res-183", "sourceId": "wei", "url": "...", "label": "...", "type": "doc" }`
2. 在目标模块的 `modules[].resources` 追加 `{ "resourceId": "res-183", "label": "..." }`
3. 更新 `meta.stats.resources`
4. 运行 `node build/validate.mjs --links` 确认可达

**加一个关卡**：在 `stages` 追加对象（`order` 必须唯一），同步更新 `meta.stats`。

**定期维护**：更新 `meta.verifiedAt`，重跑 `--links`，把失效链接替换或移除。

---

## 设计取舍

这份地图不是资源清单，是**一条带验收标准的能力路线**。几个关键判断：

- **第 2 关（产品定义）是分水岭** —— 多数 AI PM 的失败不在不懂技术，而在定义不了「什么叫做成了」。
- **评测集单独成模块** —— 如果整份地图只留一个模块，留这个。
- **第 4 关（体验手艺）必须单设** —— 模型能力不稀缺后，流失来自等待感、失控感、信任崩塌，纯产品问题。
- **同主题只留一条主源**，避免信息过载；其余降为补充。
- **冲突取信优先级：册 > 维 > 学 > 库 > 选** —— 实践者讲取舍、一手信源讲事实、课程讲原理、百科求广、速记求快。

数据来源：5 个中文开源仓库（learn-ai / AIPM-Wiki / AIPM / ai-product-playbook / awesome-ai-product-manager），英文资源与 4 个过期仓库已剔除。内容版权归各原作者所有。

---

*数据核验日 2026-11-24 · 182 条链接全部实测可达*

---

## 资料库（合并自 Alaraby527 的两个仓库）

`dist/library/` 是静态多页站点，由 `build/build_library.mjs` 生成，数据在 `data/vendor/`（由 `build/import_vendor.mjs` 从 `vendor/` 下的两个仓库导入）。

| 内容 | 数量 | 来源 |
|---|---|---|
| 知识库全文 | 197 篇 | AIPM-Wiki（archlizheng，**CC BY-NC-SA 4.0**，非商用，需署名） |
| 12 周计划 | 12 周 / 84 个任务 | aipm-learning-assistant |
| 面试题库 | 20 题，含答案与追问 | 同上 |
| 能力自测 | 15 题 / 5 维度 | 同上 |
| 知识卡 | 10 张 | 同上 |
| 方法论笔记 | 15 篇 | ai-pm-methodology-notes |

- 六关里引用的 59 条维基资源，54 条直接打开站内全文，5 条找不到对应文章仍为外链。
- Markdown 由零依赖的 `build/markdown.mjs` 渲染，所有文本转义，不执行原文中的 HTML。
- `server.mjs` 提供 `/library/`，只放行 dist/library 内的 `.html` / `.css`，路径穿越返回 404。

---

## 练习场（学习方法驱动）

资料库里的内容是「输入」，练习场是「输出」——四个有学习科学依据的机制：

| 机制 | 做法 | 依据 |
|---|---|---|
| 检索练习 | 复习卡先回忆再翻面 | 测试效应（Roediger & Karpicke） |
| 间隔重复 | Leitner 盒子，1→2→4→7→15→30 天，每日新卡上限 5 张 | Ebbinghaus 遗忘曲线 |
| 费曼技巧 | 选概念 → 合上资料写讲解 → 3 项自查 | 费曼技巧 |
| 情境迁移 | 15 道情境题（`data/practice.json`），选项带 good/ok/bad 反馈 | 迁移学习 / 案例教学 |

- 复习卡由 31 个模块（核心结论 + 例子）和 10 张知识卡自动生成，共 41 张。
- 进度都在本机 localStorage（`ai-pm-learning-map:srs:v1` / `:scen:v1` / `:feynman:v1`），不上传。
- 首页「练习场」入口会显示今日到期张数。
- 校验：`python3 build/verify_outputs.py` 会检查情境题数量、moduleId 合法性、每题恰一个推荐答案。
