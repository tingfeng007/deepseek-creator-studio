<div align="center">
  <img src="./icon.svg" width="72" height="72" alt="文枢工坊 · QuillAxis 图标" />
  <h1>文枢工坊 · QuillAxis</h1>
  <p><strong>面向「小红书图文 + 微信公众号深度长文 + 长短篇小说」三栖全链路创作的 DeepSeek Harness 开源工作台插件</strong></p>
  <p>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-C93B2B.svg" alt="License: MIT" /></a>
    <img src="https://img.shields.io/badge/DeepSeek%20Harness-v3.8.1-262320.svg" alt="DeepSeek Harness Plugin v3.8.1" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D20-339933.svg" alt="Node.js >= 20" />
    <img src="https://img.shields.io/badge/Tests-362%20Passing-2E7D32.svg" alt="Tests: 362 Passing" />
  </p>
</div>

> **顶栏 / 侧栏一键切换三栖创作流**：
> - **小红书全链路图文**：8 套克制表情原生排版 · 16 套策展视觉风格 & 13 大信息图版式（`@napi-rs/canvas` 本地 1242×1656 高清直出）· Nano Banana 6 要素生图公式 · **本机浏览器自动传图填文存草稿**
> - **微信公众号深度长文**：**10 套结构级高定版式 + 14 套配色主题** · **按正文观点数 1+N 精准配图**（2.35:1 头条封面 + 16:9 / 4:3 文内图）· **AppID / AppSecret 直连草稿箱推送** · 好文链接提取与全网热点捕获
> - **长短篇小说工作台**：长篇分卷/章节/伏笔连续性档案 + **短故事单篇闭环** · **小说封面工坊（8 套风格 × 古风竖排/海报/腰封 × 高清 PNG 渲染）** · **小说 AI 顾问（`Ctrl+/`）** · **番茄批量导出 TXT + 本机浏览器自动填表存草稿**
> - **灵感策略中心 & 双模型路由**：5 轴 SVG 策略雷达驾驶舱 · 多列漏斗选题看板 · 一键「补全需求」· 写作/审稿双模型独立路由与实时测速

---

## 本地预览版 · 创作首页与专注写作

![浅色工作台](./docs/screenshots/06-atelier.png)

[深色主题](./docs/screenshots/07-atelier-dark.png) · [窄窗口](./docs/screenshots/08-atelier-narrow.png)

首页可以按平台、收藏和排期筛选作品。排期按日期排序，只展示尚未发布的作品。从作品库或创作日历打开文章后，使用编辑器左上角的返回箭头可以回到原来的筛选结果或日期。选择「讨论」可先梳理思路，切换「写稿」可沿用输入内容。返回首页后，「接续讨论」可展开尚未成稿的对话。要另起话题，请从「新建作品」开始。

打开作品后，点击「专注写作」可收起导航和对话，按 Esc 或点击「退出专注」恢复。选中正文使用润色、精简、扩写或去 AI 味，可在对比窗口继续编辑建议，确认后再替换。审阅期间如果原文有变动，需要重新选择。

- **作品库**支持画廊、列表和瀑布流。点击书签收藏作品，打开「归档与排期」可设置文件夹、标签和日期。搜索也会匹配文件夹和标签。
- **创作日历**可以新建选题、安排已有作品和拖动改期。日期随作品保存，移动时保留原时刻，不会自动发布。
- **写作记忆**按平台和账号分别管理。在编辑器内可从当前正文提取文风，手动修改后勾选启用。启用后，写作对话和选区改写会把这些偏好发送给模型。可以随时关闭或删除。
- **本机恢复**会暂存未发送的输入和参考素材，刷新后按作品恢复。新建对话会清空首页当前输入。写作记忆、收藏、文件夹、标签和未发送内容均保存在本机浏览器的本地存储中，不包含在工作区备份内。清理站点数据会丢失这些内容，共用设备请勿保存敏感信息。

[编辑器](./docs/screenshots/09-studio-editor.png) · [专注写作](./docs/screenshots/10-studio-focus.png) · [作品库](./docs/screenshots/11-library.png) · [创作日历](./docs/screenshots/12-calendar.png) · [审阅改写](./docs/screenshots/13-review.png)

创作首页可直接打开下列工具。编辑已有作品时，点击对话输入框旁的书本图标。按 Ctrl / Cmd + Shift + P 可搜索常用功能及已保存的笔记标题、正文、需求和话题，原来的 Ctrl / Cmd + K 仍用于聊天。

- **知识库**支持粘贴文字、导入 TXT / Markdown、提取文章链接和保存提示词。资料按账号保存在本机。选择引用后可以先在参考素材里核对，发送时该片段会交给写作模型。清除本机存储或换设备前请先备份。
- **文风诊断**可从知识库选择最多 10 篇自己的旧作，每篇至少 40 字。诊断使用本地规则提示重复、套话和需要核对的断言，不能据此判断作者身份。
- **双模型盲测**将同一段需求分别发送给两个模型，实际使用可能产生两次费用。可点击段落组合新稿，关闭前请先保存。独立预览仅模拟返回值。
- **数据复盘**按平台和账号查看最新累计数据，保留最近 90 条历史记录。可导出当前数据为 CSV，或把选题规划要求追加到输入框。
- **设置 → 外观与数据**提供 JSON 和 ZIP。两者均包含笔记、账号人设、本机知识库、实盘记录、已保存小说与章节档案。ZIP 还包含笔记图片和小说封面底图，每张最多 12 MiB，解压后合计最多 256 MiB。导入前校验文件和图片，恢复时新建作品，按同平台同名匹配账号。重复导入会产生重复作品。备份不含连接凭据、平台草稿回执、未采用候选稿或任务历史。正文和资料为明文，请妥善保管。

独立预览在安装开发依赖后可离线加载界面。示例作品和模型响应仅用于演示，请在 DeepSeek Harness 中保存正式作品。

## 界面一览

<table>
  <tr>
    <td width="50%">
      <strong>创作工作台（双栏 AI 协作 + 实时编辑）</strong><br />
      <img src="./docs/screenshots/01-studio-create.png" alt="创作工作台双栏协作" />
    </td>
    <td width="50%">
      <strong>灵感策略中心（深色模式 · 5 轴选题雷达）</strong><br />
      <img src="./docs/screenshots/02-inspire-radar-dark.png" alt="灵感策略中心深色模式" />
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>小说封面工坊（8 风格 × 古风竖排 × 高清 PNG）</strong><br />
      <img src="./docs/screenshots/03-novel-cover-studio.png" alt="小说封面工坊" />
    </td>
    <td width="50%">
      <strong>小说 AI 顾问（上下文感知只读剧情问答）</strong><br />
      <img src="./docs/screenshots/04-novel-ai-consultant.png" alt="小说 AI 顾问" />
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <strong>内容库（小红书 3:4 + 公众号 2.35:1 混排画廊）</strong><br />
      <img src="./docs/screenshots/05-library-gallery.png" alt="内容库多平台作品画廊" />
    </td>
  </tr>
</table>

---

## 安装与分享给他人使用

本插件运行在 **DeepSeek Harness** 桌面端中，全部创作数据与密钥仅保存在用户各自电脑本地：

### 方式一：打包独立安装包（零命令行门槛，推荐）
1. 在干净的 Git 工作区运行：
   ```bash
   npm run pack:release
   ```
2. 将生成的 **`artifacts/creator-studio-v3.8.1-release.zip`** 分享给他人（内含 `plugin/release.json` 版本溯源信息与 `*-SHA256SUMS.txt` 校验文件）。
3. 接收方解压后只需：
   - **Windows**：双击 **`双击安装-Windows.bat`** → 彻底退出并重启 DeepSeek Harness。
   - **macOS / Linux**：在解压目录终端运行 **`bash install.sh`** → 彻底退出并重启 DeepSeek Harness。
   > 前置要求：已安装 DeepSeek Harness 与 Node.js `>= 20`（[nodejs.org](https://nodejs.org/)）。支持 `.\install.ps1 -Rollback` / `bash install.sh --rollback` 一键回退版本（作品与账号数据完整保留）。

### 方式二：从 GitHub 仓库克隆安装
```bash
git clone https://github.com/tingfeng007/deepseek-creator-studio.git
cd deepseek-creator-studio
npm install
npm run build
# Windows PowerShell:
.\scripts\install.ps1
# macOS / Linux:
bash scripts/install.sh
```

### 方式三：无宿主独立浏览器预览
无需启动 DeepSeek Harness 即可在本地浏览器预览界面与 `@napi-rs/canvas` 实时排版渲染：
```bash
npm install && npm run build && npm run preview
# 深色中文：http://127.0.0.1:47831/?theme=dark&lang=zh
# 浅色英文：http://127.0.0.1:47831/?theme=light&lang=en
```

---

## 核心板块全景

### 1. 创作工作台（Dual-Pane Studio & AI Co-Pilot）
- **零营销大图直入创作**：首屏「文枢工坊」徽标 + 一句话输入栏 + **一键「补全需求」**（基于目标读者、载体篇幅、结构、口吻、视觉与质量底线 6 维度自动补全模糊灵感）。
- **双栏实时编辑与预览**：左侧 AI 对话流（支持 42 条 `/` 斜杠指令与局部返修）+ 右侧纸面正文编辑器与手机/公众号双模式模拟器，支持 `Ctrl+Z / Ctrl+Shift+Z` 30 步撤销重做与 `Ctrl+S` 快捷保存。
- **写作 / 审稿双模型独立路由**：支持为写作与审稿分别绑定不同服务商与推理深度（`auto / low / medium / high`），内置实时测速（⚡）、收藏置顶与最快在线模型一键切换。

### 2. 灵感策略中心（Inspiration Strategy Radar）
- **5 轴交互策略雷达驾驶舱**：实时测算 `流量爆款 / 干货收藏 / 搜索长尾 / 信任转化 / 实时热榜` 五维均衡度与备稿续航周数，点击雷达顶点直达筛选或热榜，底部提供「AI 一键补齐短板」。
- **多列漏斗选题看板**：按漏斗类型着色的卡片网格，支持 1→8 选题裂变、长文拆连载、对标笔记拆解与旧稿防重提醒。
- **全网多源热点雷达**：按来源分布与相关性信号条排序，一键勾选热点改写为小红书或公众号草稿。

### 3. 视觉排版与出图引擎（16 风格 · 13 版式 · Nano Banana）
- **本地零成本高清直出**：基于 `@napi-rs/canvas` 输出 `1242×1656`（小红书 3:4）、`1800×766`（公众号 2.35:1 头条封面）与 `1656×932` / `1440×1080` 文内信息图。
- **公众号观点级 1+N 精准配图**：自动提取正文 `## 章节 / 核心观点`，一对一生成「头条封面 + N 张观点文内图」，支持纯氛围无字呼吸图与降维信息图混排。
- **Nano Banana 6 要素视觉公式**：结构化约束每页 `imagePrompt` 的主体动作、材质质感、光影情绪、景别镜头、媒介色板与四周留白，支持付费出图前冻结清单与显式确认门禁。

### 4. 作品库、账号定位与任务中心
- **作品库（Library）**：支持卡片画廊 / 列表 / 状态看板 / 发布日历视图、`.ics` 日历导出、批量高清排版、Markdown 与全库 JSON 备份导入导出（严格剥离密钥）。
- **账号定位（Accounts）**：多账号人设、口吻 DNA、内容支柱与实盘爆款记忆管理，一键切换创作上下文。
- **任务中心（Tasks）**：异步任务实时进度、耗时统计与断点恢复。

### 5. 长短篇小说工作台（Novel Studio）
- **双体裁工作流**：支持**长篇连载**（分卷大纲、章节正文、伏笔与连续性档案、百万字索引检索）与**短故事模式**（番茄/七猫单篇闭环、字数失焦自动对齐、全篇连读与 hook 自检）。
- **小说封面工坊**：内置 **8 套题材精装风格 × 4 套出版/网文版式（含古风竖排书卷与印章）× 3 种标准比例（3:4 / 2:3 / 16:9）**，支持零成本实时预览与本地高清 PNG 渲染下载、AI 封面策划、本地底图上传或可选 AI 无字底图生成，并与书架封面缩略图自动联动。
- **小说 AI 顾问（`Ctrl+/`）**：右侧可折叠只读问答面板，自动带入设定、人物、置顶规则、未回收伏笔及当前章节正文，随时讨论剧情漏洞、动机与反转，绝不误改正文。
- **跨端导出与草稿助手**：一键导出 `Markdown / TXT / 番茄批量分章 TXT`，并支持本机浏览器半自动填表存草稿。

---

## 设计系统与工程门禁

完整视觉与交互规范见 **[DESIGN.md](./DESIGN.md)**，并由自动化测试与构建脚本强制守护：
1. **克制扁平编辑部美学**：零 3D 高光内凹、零静态卡片阴影，依靠 `1px` 细边框与 5 层表面色阶构建暗/亮双模式层次。
2. **零字面量色值 & 宿主令牌白名单**：`src/style.css` 严禁 `#hex`、`rgb()`、`rgba()`、`hsl()`、`hsla()`，仅允许使用 10 个合法宿主 `--dsw-alias-*` 令牌配合 `color-mix()`。
3. **100% 中英双语对齐**：`src/locales.js` 中 `zh` 与 `en` 字典键位及 `{placeholder}` 占位符严格一致。
4. **安全与计费隔离**：密钥按端点作用域隔离存储；付费出图与密钥变更严格要求 UI `userAction: true` 显式确认（详见 [SECURITY.md](./SECURITY.md)）。

---

## 本地开发与验证

```bash
# 安装依赖
npm install

# 构建宿主模块 dist/v370/* 与前端单文件包 dist/client.js（同步校验 CSS 零硬编码与双语对齐）
npm run build

# 运行全量测试套件（362 项单元测试、安全边界、静态不变量与无头烟雾渲染）
npm run check

# 启动无宿主浏览器预览
npm run preview
```

---

## 目录结构

```text
├── src/
│   ├── index.js                # DSH 插件入口、HTTP 路由、工具白名单与请求校验
│   ├── store.js                # Zod 数据契约、持久化服务、版本快照与密钥隔离
│   ├── runner.js               # 异步创作任务队列与 AI 阶段调度
│   ├── ai.js                   # 小红书/公众号写作编排、Nano Banana 规则与定向返修
│   ├── writing-system.js       # 5 大写作方法、Voice DNA 与确定性质量检查
│   ├── agent-providers.js      # 订阅服务商 & 自定义 API 适配器（进程/SSRF 加固）
│   ├── article-extract.js      # 文章引用抓取与 SSRF/重定向/编码防护
│   ├── hotspots.js             # 多源实时热点采集与 RSS/Atom 容错解析
│   ├── wechat-api.js           # 微信公众号 Token 与草稿箱直推客户端
│   ├── wechat-format.js        # 公众号 10 套结构版式 + 14 套主题、XSS 过滤与摘要清洗
│   ├── browser-drafts.js       # 番茄小说 & 小红书格式清洗与本机浏览器存草稿服务
│   ├── novel.js                # 小说工作台后端服务入口
│   ├── novel-manuscript.js     # 长短篇分卷/章节解析与导入导出
│   ├── novel-continuity.js     # 连续性档案、伏笔追踪与证据检索
│   ├── novel-launch.js         # 一键开书/短故事启动与结构化 JSON 容错解析
│   ├── novel-market.js         # 番茄平台体裁/字数/导出规格适配
│   ├── novel-cover.js          # 小说封面 8 套风格、4 套版式、实时 SVG 与提示词规范
│   ├── novel-cover-render.js   # 小说高清封面 PNG 本地渲染器（@napi-rs/canvas）
│   ├── visual.js               # 16 套视觉风格、13 种版式与 SVG 安全清洗
│   ├── editorial.js            # 本地 Canvas 2D 中文矢量与图表排版引擎
│   ├── media.js                # 图片资产存储、像素炸弹拦截与 ZIP 打包
│   ├── connections.js          # 宿主目录探测与独立服务商连接测试
│   ├── content-fingerprint.js  # 内容指纹与审稿过期校验
│   ├── run-cleanup.js          # 运行态清理与中断恢复
│   ├── model.js                # 前端状态模型、雷达几何、需求补全与导入导出
│   ├── locales.js              # 100% 对齐的中英双语词典
│   ├── client.js               # 主工作台 React 界面（创作/灵感/作品库/账号/任务/设置）
│   ├── novel-client.js         # 小说工作台前端（长篇/短故事/Diff/专注写作）
│   ├── novel-launch-client.js  # 小说一键开书向导弹窗
│   ├── novel-presets.js        # 小说题材预设与字数档位
│   ├── novel-diff.js           # 章节修订前后对比工具
│   └── style.css               # 100% 主题令牌驱动的扁平化响应式样式表
├── scripts/                    # 构建器（build.mjs）、打包器（pack-release.mjs）、安装器与预览服务
├── locale/                     # 宿主插件清单多语言元数据（zh.json / en.json）
├── tests/                      # 362 项自动化单测、安全与无头 UI 回归套件
├── DESIGN.md                   # 文枢工坊设计系统规范
├── CONTRIBUTING.md             # 贡献指南与 PR 检查清单
├── SECURITY.md                 # 安全、隐私与计费边界声明
├── CHANGELOG.md                # 版本变更记录
├── icon.svg                    # 「朱砂书印」矢量品牌图标
└── LICENSE                     # MIT 开源协议
```

---

## 开源协议与安全

- 本项目基于 [MIT License](./LICENSE) 开源。
- 欢迎通过 [CONTRIBUTING.md](./CONTRIBUTING.md) 提交 Issue 或 Pull Request；若发现安全或密钥边界隐患，请先阅读 [SECURITY.md](./SECURITY.md)。
