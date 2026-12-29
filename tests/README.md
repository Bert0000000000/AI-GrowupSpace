# 回归测试

测试面向 `Agent技能书.html`（页面 + 本地知识库同步服务）。测试脚本通过相对路径定位仓库根目录，不需要修改成本机路径。

## 前置条件

- Node.js 20+。
- 已启动带远程调试端口 `9333` 的 Chrome。下面以 PowerShell 为例（Chrome 安装路径按自己的系统调整）：

```powershell
$Repo = (Get-Location).Path
$Profile = Join-Path $Repo '.tmp\chrome-profile'
$Chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'   # macOS 可用 "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
& $Chrome --headless=new --remote-debugging-port=9333 `
  "--user-data-dir=$Profile" `
  --no-first-run --no-default-browser-check --disable-gpu about:blank
```

- **先停止真实知识库服务**（占用 8799 的 `src/server.mjs`），否则测试会中止或拒绝运行。测试数据全部写入仓库内 `.tmp/agent-skillbook-test-root/`，不会碰真实知识库。

## 测试文件

| 文件 | 验证内容 | 是否自动起服务 |
| --- | --- | --- |
| `persist-test.mjs` | 离线暂存、服务恢复后补写、单文件与嵌入预览（`iframe sandbox`）、localStorage 被禁时从知识库恢复 | 是（使用 `AGENT_SKILLBOOK_ROOT=<仓库>/.tmp/agent-skillbook-test-root` 起 8799） |
| `outputs-test.mjs` | 产出记录表单、增删、筛选、导出 JSON/Markdown、导入、知识库恢复、移动端布局 | 否；需手动用隔离测试根目录启动测试服务 |
| `reset-protect-test.mjs` | 重置 / 旧页面 epoch 保护，防止旧标签页把过期数据写回 | 否；针对 8799 测试服务运行 |
| `epoch-test.mjs` | 服务端 epoch 校验（旧 epoch 409、reset 后不能复活旧记录） | 否；针对 8799 测试服务运行 |
| `cdp-test.mjs` | 总览、技能树、点亮、路线、工坊、资源库、导出/导入、移动端布局 | 否；必须停止 8799 服务（避免自动保存影响真实记录） |
| `link-test.mjs` | 嵌入式预览中的外链弹窗、复制链接、资源筛选 | 否；必须停止 8799 服务 |
| `tree-test.mjs` | 技能树布局、展开详情、产出按钮、移动端布局 | 否；必须停止 8799 服务 |
| `sandbox-test.mjs` | 沙箱嵌入（无 localStorage、无同源）下的降级与混入外部页面安全 | 使用测试内 HTTP（不使用 8799） |

## 运行方式

### 持久化全链路（推荐先跑）

```powershell
# 确保 8799 空闲
node .\tests\persist-test.mjs
```

### 产出记录测试（隔离测试根目录）

```powershell
# 1) 确保 8799 空闲后，用隔离根目录启动测试服务（另开一个终端，保持运行）
$env:AGENT_SKILLBOOK_ROOT = (Join-Path (Get-Location).Path '.tmp\agent-skillbook-test-root')
node .\src\server.mjs --no-open

# 2) 另开终端运行测试
node .\tests\outputs-test.mjs
```

测试服务健康接口会返回 `testMode: true`；`outputs-test.mjs` 会先检查该标记，防止误对真实知识库执行 reset。测试结束后关闭测试服务，再恢复真实服务：

```powershell
& '.\AgentSkillbookService\start-hidden.ps1'
```

### 防回写 / epoch

在隔离测试服务运行时：

```powershell
node .\tests\epoch-test.mjs
node .\tests\reset-protect-test.mjs
```

> 这两个测试会 `POST /api/records?reset=1` 并写入测试数据，**只对 8799 上的测试服务运行**。

### 页面交互（无服务）

```powershell
node .\tests\cdp-test.mjs
node .\tests\link-test.mjs
node .\tests\tree-test.mjs
```

这三个测试会打开 `Agent技能书.html` 并操作进度；脚本开头会检查 8799，若检测到服务在运行会直接中止，避免测试数据写入真实知识库。

## 产物

- 测试结果 JSON（`*-results.json`）与截图（`shot-*.png`）写入 `tests/` 下，已加入 `.gitignore`。
- `tests/test-import.json` 为导入夹具；`tests/test-outputs-import.json` 由 `outputs-test.mjs` 每次生成，不提交。
