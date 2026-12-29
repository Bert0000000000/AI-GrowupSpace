import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { data } from './data.mjs';
import { resolveKbDir, resolveHtmlPath } from './paths.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const portArg = args.indexOf('--port');
const PORT = portArg >= 0 && args[portArg + 1] ? Number(args[portArg + 1]) : 8799;
const NO_OPEN = args.includes('--no-open');

const HTML_PATH = resolveHtmlPath();
const KB_DIR = resolveKbDir();
const STATE_PATH = path.join(KB_DIR, 'Agent 技能书-产出与点亮记录.json');
const MD_PATH = path.join(KB_DIR, 'Agent 技能书-产出与点亮记录.md');
const BASE = `http://127.0.0.1:${PORT}`;

const skills = data.skills;
const byId = Object.fromEntries(skills.map(s => [s.id, s]));
const domains = data.domains;
const byDomain = Object.fromEntries(domains.map(d => [d.id, d]));
const projects = data.projects;
const dims = data.dims;

function emptyState() {
  return { version: 2, epoch: randomUUID(), lights: {}, projectTasks: {}, outputs: [], updatedAt: '' };
}
function newEpoch() { return randomUUID(); }
function normalizeLights(obj) {
  const out = {};
  if (obj && typeof obj === 'object') {
    Object.keys(obj).forEach(k => {
      const v = obj[k];
      if (byId[k] && Number.isInteger(v) && v >= 0 && v <= 15) out[k] = v;
    });
  }
  return out;
}
function normalizeTasks(obj) {
  const out = {};
  projects.forEach(p => {
    const arr = obj && Array.isArray(obj[p.id]) ? obj[p.id] : [];
    out[p.id] = p.tasks.map((_, i) => Boolean(arr[i]));
  });
  return out;
}
function normalizeOutputs(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  arr.slice(0, 5000).forEach((o, i) => {
    if (!o || typeof o !== 'object') return;
    const skillId = String(o.skillId || '');
    if (!byId[skillId]) return;
    const title = String(o.title || '').trim().slice(0, 140);
    if (!title) return;
    const type = ['分享', '视频', '文章', '项目', '其他'].includes(o.type) ? o.type : '其他';
    let url = String(o.url || '').trim().slice(0, 500);
    if (url && !/^https?:\/\//i.test(url)) url = '';
    if (url) { try { const u = new URL(url); if (u.protocol !== 'http:' && u.protocol !== 'https:') url = ''; else url = u.href; } catch (e) { url = ''; } }
    const date = /^\d{4}-\d{2}-\d{2}$/.test(o.date || '') ? o.date : new Date().toISOString().slice(0, 10);
    const note = String(o.note || '').trim().slice(0, 300);
    const id = /^[a-zA-Z0-9_-]{4,40}$/.test(o.id || '') ? o.id : `out-${Date.now().toString(36)}-${i}-${Math.random().toString(36).slice(2, 6)}`;
    out.push({ id, skillId, type, title, url, date, note, createdAt: o.createdAt || new Date().toISOString() });
  });
  return out;
}
function normalizeState(input, fallbackEpoch) {
  const s = input && typeof input === 'object' ? input : {};
  const lights = normalizeLights(s.lights);
  const projectTasks = normalizeTasks(s.projectTasks);
  const outputs = normalizeOutputs(s.outputs);
  let updatedAt = typeof s.updatedAt === 'string' && !isNaN(Date.parse(s.updatedAt)) ? s.updatedAt : '';
  const hasAny = Object.keys(lights).length > 0 || outputs.length > 0 || Object.values(projectTasks).some(a => a.some(Boolean));
  if (!updatedAt && hasAny) updatedAt = new Date().toISOString();
  const epoch = typeof s.epoch === 'string' && /^[a-zA-Z0-9-]{8,64}$/.test(s.epoch) ? s.epoch : (fallbackEpoch || newEpoch());
  return { version: 2, epoch, lights, projectTasks, outputs, updatedAt };
}
function popcount(n) { let c = 0; while (n) { c += n & 1; n >>= 1; } return c; }
function emptyProgress() { return { lights: {}, projectTasks: {}, outputs: [], updatedAt: '' }; }
let state = (() => {
  try {
    if (fs.existsSync(STATE_PATH)) return normalizeState(JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')), newEpoch());
  } catch (e) {
    console.error('[kb] 现有 JSON 无法解析，暂以空进度启动：', e.message);
  }
  return emptyState();
})();

function mdCell(v) {
  return String(v == null ? '' : v).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}
function buildMarkdown(s) {
  const now = new Date();
  const stamp = now.toLocaleString('zh-CN', { hour12: false });
  let lit = 0, mastered = 0;
  skills.forEach(sk => { const l = s.lights[sk.id] | 0; lit += popcount(l); if (l === 15) mastered += 1; });
  let pDone = 0, pTotal = 0;
  projects.forEach(p => {
    const arr = s.projectTasks[p.id] || [];
    pDone += arr.filter(Boolean).length; pTotal += p.tasks.length;
  });
  const lines = [];
  lines.push('# Agent 技能书 · 产出与点亮记录');
  lines.push('');
  lines.push('> 本文件由《Agent 技能书》本地页面自动维护，记录学习点亮、实战任务与对外产出。');
  lines.push(`> 最后更新：${stamp}（${mdCell(s.updatedAt || '暂无')}）`);
  lines.push('> 同目录的 `Agent 技能书-产出与点亮记录.json` 是精确恢复用的数据文件；本 Markdown 用于阅读与检索。');
  lines.push('');
  lines.push('## 概览');
  lines.push('');
  lines.push(`- 已点亮：**${lit} / ${skills.length * 4}** 盏灯`);
  lines.push(`- 已掌握：**${mastered} / ${skills.length}** 项技能（概念 · 实操 · 作品 · 传授四维全亮）`);
  lines.push(`- 实战任务：**${pDone} / ${pTotal}** 项完成`);
  lines.push(`- 已记录产出：**${s.outputs.length}** 条`);
  lines.push('');
  lines.push('## 一、技能点亮进度');
  lines.push('');
  lines.push('| 领域 | 技能 | 概念 | 实操 | 作品 | 传授 | 状态 |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  domains.forEach(d => {
    skills.filter(sk => sk.domain === d.id).forEach(sk => {
      const l = s.lights[sk.id] | 0;
      const cells = dims.map((_, i) => (l >> i) & 1 ? '✅' : '⬜').join(' | ');
      lines.push(`| ${mdCell('M' + d.num + ' ' + d.title)} | ${mdCell(sk.title)} | ${cells} | ${l === 15 ? '已掌握' : (l > 0 ? '进行中' : '未开始')} |`);
    });
  });
  lines.push('');
  lines.push('## 二、实战项目');
  lines.push('');
  projects.forEach(p => {
    const arr = s.projectTasks[p.id] || [];
    lines.push(`### ${p.num} ${p.title}`);
    lines.push('');
    p.tasks.forEach((t, i) => lines.push(`- [${arr[i] ? 'x' : ' '}] ${t}`));
    lines.push('');
  });
  lines.push('## 三、产出记录');
  lines.push('');
  if (!s.outputs.length) {
    lines.push('暂无产出记录。');
  } else {
    lines.push('| 日期 | 类型 | 标题 | 关联技能 | 链接 | 备注 |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    [...s.outputs].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || '')).forEach(o => {
      const sk = byId[o.skillId];
      const d = sk ? byDomain[sk.domain] : null;
      const skillLabel = sk ? `${d ? 'M' + d.num + ' ' + d.title + ' / ' : ''}${sk.title}` : o.skillId;
      lines.push(`| ${mdCell(o.date)} | ${mdCell(o.type)} | ${mdCell(o.title)} | ${mdCell(skillLabel)} | ${mdCell(o.url)} | ${mdCell(o.note)} |`);
    });
  }
  lines.push('');
  lines.push('## 关联');
  lines.push('');
  lines.push('- 学习资源与数据源：[Agent 技能书数据源](./Agent%20技能书数据源.md)');
  lines.push('- 交互页面：`Agent技能书.html`（仓库根目录，本机服务 http://127.0.0.1:8799/）');
  lines.push('');
  return lines.join('\n');
}

let writeChain = Promise.resolve();
function persist() {
  const run = async () => {
    await fsp.mkdir(KB_DIR, { recursive: true });
    const jsonText = JSON.stringify(state, null, 2) + '\n';
    const tmp = STATE_PATH + '.tmp';
    await fsp.writeFile(tmp, jsonText, 'utf8');
    await fsp.rename(tmp, STATE_PATH);
    await fsp.writeFile(MD_PATH, buildMarkdown(state), 'utf8');
  };
  writeChain = writeChain.then(run, run);
  return writeChain;
}

const ALLOWED_ORIGINS = new Set([BASE, `http://localhost:${PORT}`, 'null']);
function corsHeaders(req) {
  const origin = req.headers.origin;
  if (!origin || !ALLOWED_ORIGINS.has(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
}
function sendJSON(req, res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...corsHeaders(req) });
  res.end(body);
}
function readBody(req, limit = 3 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', BASE);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { ...corsHeaders(req), 'Access-Control-Max-Age': '600' });
      res.end();
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/health') {
      sendJSON(req, res, 200, { ok: true, port: PORT, testMode: Boolean(process.env.AGENT_SKILLBOOK_ROOT), kbDir: KB_DIR, epoch: state.epoch, updatedAt: state.updatedAt || null, outputs: state.outputs.length });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/records') {
      sendJSON(req, res, 200, { ok: true, state });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/records') {
      const raw = await readBody(req);
      let body;
      try { body = JSON.parse(raw); } catch (e) { sendJSON(req, res, 400, { ok: false, error: 'invalid json' }); return; }
      if (!body || typeof body !== 'object' || (body.lights && typeof body.lights !== 'object') || (body.outputs && !Array.isArray(body.outputs))) {
        sendJSON(req, res, 400, { ok: false, error: 'invalid payload' });
        return;
      }
      // 仅显式 reset=1 才允许清空；清空后生成新的 epoch，旧页面因 epoch 不匹配无法把过期数据写回。
      if (url.searchParams.get('reset') === '1') {
        state = normalizeState({ lights: {}, projectTasks: {}, outputs: [], updatedAt: new Date().toISOString(), epoch: newEpoch() });
        await persist();
        sendJSON(req, res, 200, { ok: true, reset: true, savedAt: new Date().toISOString(), outputs: 0, epoch: state.epoch });
        return;
      }
      if (typeof body.epoch !== 'string' || !body.epoch) {
        sendJSON(req, res, 409, { ok: false, error: 'epoch_required', epoch: state.epoch, state });
        return;
      }
      if (body.epoch !== state.epoch) {
        sendJSON(req, res, 409, { ok: false, error: 'epoch_mismatch', epoch: state.epoch, state });
        return;
      }
      state = normalizeState(body, state.epoch);
      if (!state.updatedAt) state.updatedAt = new Date().toISOString();
      await persist();
      sendJSON(req, res, 200, { ok: true, savedAt: new Date().toISOString(), outputs: state.outputs.length, epoch: state.epoch });
      return;
    }
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/Agent技能书.html' || url.pathname === '/Agent%E6%8A%80%E8%83%BD%E4%B9%A6.html')) {
      if (!fs.existsSync(HTML_PATH)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('未找到 Agent技能书.html，请先运行 build.mjs 重建页面。');
        return;
      }
      const html = await fsp.readFile(HTML_PATH, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
      res.end(html);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  } catch (e) {
    console.error('[kb] request error:', e);
    if (!res.headersSent) sendJSON(req, res, 500, { ok: false, error: 'server error' });
    else res.end();
  }
});

function openBrowser() {
  try {
    if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', BASE + '/'], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
    else if (process.platform === 'darwin') spawn('open', [BASE + '/'], { detached: true, stdio: 'ignore' }).unref();
    else spawn('xdg-open', [BASE + '/'], { detached: true, stdio: 'ignore' }).unref();
  } catch (e) {
    console.error('[kb] 自动打开浏览器失败：', e.message);
  }
}
server.on('error', err => {
  if (err.code === 'EADDRINUSE') {
    console.error(`端口 ${PORT} 已被占用：知识库服务可能已在后台运行。`);
    if (!NO_OPEN) openBrowser();
    process.exit(0);
  } else {
    console.error('[kb] server error:', err);
    process.exit(1);
  }
});
server.listen(PORT, '127.0.0.1', async () => {
  console.log(`[kb] Agent 技能书已启动：${BASE}/`);
  console.log(`[kb] 知识库记录：${MD_PATH}`);
  console.log('[kb] 关闭本窗口或按 Ctrl+C 停止；记录已实时写入知识库。');
  try { await persist(); } catch (e) { console.error('[kb] 初始写入失败：', e.message); }
  if (!NO_OPEN) openBrowser();
});
