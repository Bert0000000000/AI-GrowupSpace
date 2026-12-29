import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { data } from './data.mjs';
import { resolveKbDir, relativePageLink } from './paths.mjs';

const dir = resolveKbDir();
const out = path.join(dir, 'Agent 技能书数据源.md');
const pageLink = relativePageLink(dir);
const { resources, skills, projects, meta } = data;

const useMap = Object.fromEntries(resources.map(r => [r.id, []]));
skills.forEach(s => s.resources.forEach(id => useMap[id].push(s.id)));
projects.forEach(p => p.resources.forEach(id => useMap[id].push(p.id)));

const byPlatform = { bilibili: [], github: [], doc: [] };
resources.forEach(r => byPlatform[r.platform].push(r));
const escTable = s => String(s).replace(/\|/g, '\\|');

const lines = [];
lines.push('# Agent 技能书 · 数据源');
lines.push('');
lines.push(`> 归档时间：${meta.verifiedAt} ｜ 对应页面：[Agent技能书.html](<${pageLink}>)`);
lines.push('> 用途：Agent 技能书 56 个技能节点的学习资源清单；网页离线时，也能按这张表查找课程、仓库与原始文档。');
lines.push('');
lines.push('## 一、概览');
lines.push('');
lines.push('| 类型 | 数量 | 说明 |');
lines.push('| --- | --- | --- |');
lines.push(`| B 站课程 | ${byPlatform.bilibili.length} | 体系课 + 专题讲解；用视频 API 核实标题、UP 主与时长 |`);
lines.push(`| GitHub 仓库 | ${byPlatform.github.length} | 可运行代码、教程与框架；星标为核验时数据 |`);
lines.push(`| 官方文档 / 论文 | ${byPlatform.doc.length} | 原始论文与官方文章；作为概念与设计取舍的最终依据 |`);
lines.push(`| 合计 | ${resources.length} | 覆盖 8 个领域、${skills.length} 个技能节点、${data.phases.length} 个阶段、${projects.length} 个实战项目 |`);
lines.push('');
lines.push('### 怎么用这份清单');
lines.push('');
lines.push('- **不要从头刷完体系课**：每门长课只挑与当前技能节点强相关的章节；先看 1 个短讲解建立直觉，再去 GitHub 跑最小示例。');
lines.push('- **视频建立直觉 → 仓库动手 → 论文 / 文档校准**：这三类资源互补，不要只收藏不用。');
lines.push('- **每个技能节点至少点亮「实操」**：看完视频不等于掌握，能独立运行、改参数、解释结果才算。');
lines.push('- **引用说明**：每项资源后的「引用」是该资源服务的技能节点编号，可在网页的「技能树」中按编号或标题定位。');
lines.push('');
lines.push('### 核验说明');
lines.push('');
lines.push(`- B 站：${byPlatform.bilibili.length} 个视频全部通过公开视频接口核验，标题 / UP 主 / 时长与页面一致（核验日期 ${meta.verifiedAt}）。`);
lines.push('- GitHub：60 个仓库均可访问；其中 52 个在核验时通过 API 获取到星标，8 个因 API 限流仅验证了仓库页面 HTTP 200，故不显示星标（`a2aproject/A2A`、`openai/evals`、`promptfoo/promptfoo`、`Arize-ai/phoenix`、`langfuse/langfuse`、`OWASP/www-project-top-10-for-large-language-model-applications`、`protectai/llm-guard`、`NVIDIA/NeMo-Guardrails`）。');
lines.push('- 文档 / 论文：10 个链接均返回 HTTP 200；MCP 官网规范页在核验时网络不可达，已改用 GitHub 上的 MCP 规范仓库（`g-mcp-spec`）。');
lines.push('- 星标、视频时长、UP 主名称会随时间变化；本表为 2026-12-28 的快照。');
lines.push('');

function resourceLine(r, idx) {
  const refs = useMap[r.id] || [];
  const refStr = refs.length ? `引用：${refs.join('、')}` : '引用：—';
  if (r.platform === 'bilibili') {
    return `- **b${idx} · [${r.title}](${r.url})** — ${r.meta}；${r.desc} ${refStr}。`;
  }
  if (r.platform === 'github') {
    const metaStr = r.stars != null ? `★ ${(r.stars >= 1000 ? (r.stars / 1000).toFixed(1) + 'k' : r.stars)}` : '星标未取（已核验可访问）';
    return `- **${r.id} · [${r.title}](${r.url})** — ${metaStr}；${r.desc} ${refStr}。`;
  }
  return `- **${r.id} · [${r.title}](${r.url})** — ${r.meta}；${r.desc} ${refStr}。`;
}

lines.push('## 二、B 站课程');
lines.push('');
byPlatform.bilibili.forEach((r, i) => lines.push(resourceLine(r, i + 1)));
lines.push('');
lines.push('## 三、GitHub 开源项目');
lines.push('');
byPlatform.github.forEach(r => lines.push(resourceLine(r)));
lines.push('');
lines.push('## 四、官方文档与论文');
lines.push('');
byPlatform.doc.forEach(r => lines.push(resourceLine(r)));
lines.push('');
lines.push('## 五、与页面对应');
lines.push('');
lines.push(`- 交互页面：[Agent技能书.html](<${pageLink}>)（单文件，离线可用；可导出 JSON / Markdown）。`);
lines.push('- 自动记录：知识库服务在后台运行时，页面会把点亮进度、实战任务勾选与全部产出记录实时写入 [[1-知识库/技术/Agent 学习/Agent 技能书-产出与点亮记录|Agent 技能书-产出与点亮记录]]；同目录同名 `.json` 用于页面精确恢复，`.md` 用于阅读检索。服务未连接时记录先暂存，恢复后自动补写。');
lines.push('- 完整内容：56 个技能节点、5 个阶段、4 个实战项目的定义、上手步骤与验收标准已全部归档到 [Agent 技能书-完整内容](./Agent%20技能书-完整内容.md)；本文件保留数据源与映射关系，便于检索和离线对照。');
lines.push('');
lines.push('## 六、关联笔记');
lines.push('');
lines.push('- [[1-知识库/技术/Agent 架构/00-Agent 六大架构选型指南|Agent 六大架构选型指南]]');
lines.push('- [[1-知识库/Get笔记/学习笔记/2026-09-04 AI Native 产品经理 × FDE 学习计划（12章节·4阶段）|AI Native 产品经理 × FDE 学习计划（12章节·4阶段）]]');
lines.push('- [[1-知识库/技术/README|技术领域索引]]');
lines.push('');
lines.push('---');
lines.push('');
lines.push(`*本表由 Agent 技能书 v${meta.version} 数据生成；如资源链接失效，请以页面核验日期为基准重新确认。*`);
lines.push('');

fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(out, lines.join('\n'), 'utf8');
console.log(JSON.stringify({ out, bytes: Buffer.byteLength(lines.join('\n'), 'utf8'), lines: lines.length, counts: { bilibili: byPlatform.bilibili.length, github: byPlatform.github.length, doc: byPlatform.doc.length } }, null, 2));
