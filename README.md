# AI-GrowupSpace · AI 成长工作台

> Agent 技能书 + 本地知识库同步 + 个人工作台

一套可以完全在自己电脑上运行的个人学习与工作台工具：核心是 **Agent 技能书**（8 个领域、56 个技能、224 盏掌握灯），附带个人工作台离线页面与配套自检工具。

- **GitHub**：<https://github.com/Bert0000000000/AI-GrowupSpace>
- **许可**：MIT（见 [`LICENSE`](LICENSE)）
- **运行时**：Node.js 20+，零第三方依赖（不需要 `npm install`）

## 快速开始：Fork 后在本地构建

### 1. Fork 并克隆到自己的电脑

1. 打开 <https://github.com/Bert0000000000/AI-GrowupSpace>，点右上角 **Fork**。
2. 克隆 **你自己的 fork**（把 `<your-username>` 换成你的 GitHub 用户名）：

```bash
git clone https://github.com/<your-username>/AI-GrowupSpace.git
cd AI-GrowupSpace
```

3. 确认 Node.js 版本（20 或更高）：

```bash
node -v
```

### 2. 构建页面

仓库已包含构建好的 `Agent技能书.html`，可以直接打开使用；修改源码后运行下面的命令重新构建：

```bash
node src/build.mjs
# 或
npm run build
```

构建会把 `src/data.mjs`、`src/styles.css`、`src/app.js` 合成仓库根目录的 **`Agent技能书.html`**（单文件，可双击离线打开）。

### 3. 开始使用

**方式 A：直接打开页面（离线）**

双击 `Agent技能书.html` 即可阅读、点亮技能、做实战任务。学习进度保存在当前浏览器的 `localStorage` 中。

**方式 B：启动本地服务（推荐）**

```bash
node src/server.mjs
# 或
npm start
```

浏览器打开 <http://127.0.0.1:8799/>。服务在线时，点亮进度、实战任务、产出记录会**自动写入本地知识库目录**（默认是仓库内被忽略的 `kb/`），刷新或换标签页后自动恢复。

Windows 也可以双击：

- `启动Agent技能书.cmd`：前台启动并打开浏览器（可看日志，Ctrl+C 停止）；
- `AgentSkillbookService\启动Agent技能书.cmd`：后台隐藏启动并打开浏览器。

> macOS / Linux 请直接用 Node 命令；`.cmd` / `.ps1` 是 Windows 可选脚本。

### 4. 配置自己的知识库目录（可选）

不配置也能用：记录会写到仓库内的 `kb/`（已被 `.gitignore` 忽略，不会提交到 Git）。如果你希望把生成的文档和记录放进自己的 Obsidian / Markdown 知识库，复制配置示例并修改：

```bash
cp AgentSkillbookService/kb.config.example.json AgentSkillbookService/kb.config.json
```

```json
{
  "kbDir": "D:/your-vault/1-知识库/技术/Agent 学习"
}
```

- `kbDir` 可以写绝对路径（Windows 用正斜杠 `D:/...` 或双反斜杠），也可以写相对仓库的路径；目录不存在时会自动创建。
- 也可以不改配置文件，直接设置环境变量 `AGENT_SKILLBOOK_KB_DIR`（优先级更高）。
- `kb.config.json` 已被 `.gitignore` 忽略，属于每台电脑各自的配置，**不要提交**。

生成知识库文档：

```bash
node src/gen-kb.mjs        # 生成 Agent 技能书数据源.md
node src/gen-content.mjs   # 生成 Agent 技能书-完整内容.md
```

服务运行时还会自动维护：

- `Agent 技能书-产出与点亮记录.json`：页面恢复用的完整记录；
- `Agent 技能书-产出与点亮记录.md`：可读的点亮汇总、实战任务与产出清单。

## 包含什么

| 入口 | 说明 |
| --- | --- |
| `Agent技能书.html` | Agent 修炼互动教材（构建产物）：全景地图、技能树、学习路线、实战工坊、资源库、产出记录。单文件、离线可读。 |
| `启动Agent技能书.cmd` | Windows 前台启动本地服务并打开浏览器。 |
| `AgentSkillbookService/启动Agent技能书.cmd` | Windows 后台隐藏启动服务并打开浏览器。 |
| `AgentSkillbookService/kb.config.example.json` | 知识库目录配置示例。 |
| `个人工作台.html` | 独立的离线月度工作台示例：今日计划、月历、完成度时间轴；数据存浏览器 `localStorage`，内置示例任务可自行修改。 |
| `工作台自检.html` + `client.js` | DSH（DeepSeek Harness）「个人工作台」插件页面的配套自检工具；两者需放在同一目录，不影响其他功能的使用。 |
| `_selftest.mjs` | 个人工作台自检脚本（开发用，需要 `REACT_DIR` 环境变量指向 React 源码目录）。 |
| `src/` | 技能书源码：`data.mjs`（56 技能 / 5 阶段 / 4 项目 / 94 资源）、`styles.css`、`app.js`、`build.mjs`、`server.mjs`、`gen-kb.mjs`、`gen-content.mjs`、`paths.mjs` 以及已核验的公开数据快照 `data-sources/`。 |
| `tests/` | 浏览器与持久化回归测试，说明见 [`tests/README.md`](tests/README.md)。 |
| `AgentSkillbookService/` | Windows 后台启动脚本与本地知识库配置（`kb.config.json` 不提交）。 |

## 构建与脚本

需要 Node.js 20+，没有第三方 npm 依赖。

| 命令 | 作用 |
| --- | --- |
| `node src/build.mjs` | 构建 `Agent技能书.html` |
| `node src/server.mjs` | 启动本地服务（<http://127.0.0.1:8799/>），同步记录到知识库 |
| `node src/gen-kb.mjs` | 生成知识库文档 `Agent 技能书数据源.md` |
| `node src/gen-content.mjs` | 生成知识库文档 `Agent 技能书-完整内容.md` |
| `npm run test:persist` | 持久化回归测试（需 Chrome 调试端口，先停止真实服务） |
| `npm run test:outputs` | 产出记录回归测试（需隔离测试服务） |

- 修改 `src/data.mjs`、`src/styles.css`、`src/app.js` 后，重新运行 `node src/build.mjs` 才会更新页面。
- `src/data.mjs` 依赖 `src/data-sources/bili-meta.json` 与 `src/data-sources/gh-results.json` 两份已核验快照；`bili-results.json` 是 B 站检索原始记录。
- 知识库文档中的页面链接按知识库目录自动计算；移动仓库位置后重新运行生成脚本即可更新。

## 数据与隐私

- **仓库里不含任何人的学习记录**：点亮进度、实战任务、产出记录只存在你的浏览器、默认 `kb/` 或你配置的知识库目录中。
- `.gitignore` 已排除 `.tmp/`、`kb/`、`AgentSkillbookService/kb.config.json` 与测试产物；fork 后请勿把自己的个人记录或 `kb.config.json` 提交上去。
- 离线或服务暂时不可用时，页面会先在浏览器暂存并自动重试补写；在嵌入式预览（`iframe sandbox`）中浏览器存储不可用，推荐直接打开本地页面或使用 `http://127.0.0.1:8799/`。
- 技能书中的 B 站 / GitHub 资源链接指向公开页面；部分视频、文档可能有平台限制，需要联网访问。

## 与上游保持同步（可选）

```bash
git remote add upstream https://github.com/Bert0000000000/AI-GrowupSpace.git
git fetch upstream
git merge upstream/main
```

## 测试

见 [`tests/README.md`](tests/README.md)。测试需要 Node.js 20+ 与启用远程调试端口 `9333` 的 Chrome；**运行前先停止占用 8799 的真实服务**，并使用隔离测试目录，避免把测试数据写入真实知识库。

## 许可

[MIT](LICENSE) © 2026 AI-GrowupSpace contributors
