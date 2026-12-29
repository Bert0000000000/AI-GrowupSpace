import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const bookPath = path.join(root, 'Agent技能书.html');
const serverPath = path.join(root, 'src', 'server.mjs');
const standaloneUrl = pathToFileURL(bookPath).href;
const testRoot = path.join(root, '.tmp', 'agent-skillbook-test-root');
const kbDir = path.join(testRoot, '1-知识库', '技术', 'Agent 学习');
const jsonPath = path.join(kbDir, 'Agent 技能书-产出与点亮记录.json');
const mdPath = path.join(kbDir, 'Agent 技能书-产出与点亮记录.md');
const CDP = 'http://127.0.0.1:9333';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const log = (label, val) => { results.push({ label, val }); console.log(label, JSON.stringify(val)); };
function assert(c, msg) { if (!c) throw new Error('ASSERT: ' + msg); }
let child = null;
let harness = null;

async function listenFree(port) {
  try { const r = await fetch(`http://127.0.0.1:${port}/api/health`).catch(() => null); return !r; } catch { return true; }
}
async function newTarget() {
  const res = await fetch(`${CDP}/json/new?about:blank`, { method: 'PUT' });
  return res.json();
}
function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    const events = { exceptions: [], logs: [], console: [] };
    let seq = 0;
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id); pending.delete(m.id);
        if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result);
      } else if (m.method === 'Runtime.exceptionThrown') {
        events.exceptions.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description || ''));
      } else if (m.method === 'Log.entryAdded') {
        if (m.params.entry.level === 'error') events.logs.push(m.params.entry.text);
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        events.console.push(m.params.args.map(a => a.value || a.description).join(' '));
      }
    };
    ws.onopen = () => resolve({
      events,
      send(method, params = {}) { return new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); }); },
      close() { try { ws.close(); } catch (e) {} },
    });
    ws.onerror = () => reject(new Error('websocket error'));
  });
}
async function ev(c, expr) {
  const r = await c.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''));
  return r.result.value;
}
async function waitReady(c) {
  for (let i = 0; i < 100; i++) {
    await sleep(100);
    const r = await c.send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true }).catch(() => null);
    if (r && r.result && r.result.value === 'complete') return;
  }
  throw new Error('page not ready');
}
async function waitHint(c, re, timeout = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const hint = await ev(c, `document.querySelector('.save-hint')?.textContent || ''`).catch(() => '');
    if (re.test(hint)) return hint;
    await sleep(150);
  }
  throw new Error('hint did not match ' + re + ': ' + await ev(c, `document.querySelector('.save-hint')?.textContent || ''`).catch(() => ''));
}
async function waitHealth(timeout = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { const r = await fetch('http://127.0.0.1:8799/api/health'); if (r.ok) return await r.json(); } catch { }
    await sleep(120);
  }
  throw new Error('server health timeout');
}
const apiState = async () => (await (await fetch('http://127.0.0.1:8799/api/records')).json()).state;
async function closeTarget(id) { try { await fetch(`${CDP}/json/close/${id}`); } catch { } }

async function startServer() {
  child = spawn(process.execPath, [serverPath], {
    env: { ...process.env, AGENT_SKILLBOOK_ROOT: testRoot, AGENT_SKILLBOOK_NO_OPEN: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', d => process.stdout.write('[srv] ' + d));
  child.stderr.on('data', d => process.stderr.write('[srv!] ' + d));
  await waitHealth();
}

async function standaloneOfflineThenOnline() {
  const info = await newTarget();
  const c = await connect(info.webSocketDebuggerUrl);
  await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Log.enable');
  await c.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await c.send('Page.navigate', { url: standaloneUrl });
  await waitReady(c); await sleep(400);
  log('offline hint', await waitHint(c, /未连接/));
  await ev(c, `localStorage.clear()`);
  await c.send('Page.reload', {});
  await waitReady(c); await sleep(400);

  // 1) light while offline
  await ev(c, `document.querySelector('[data-tab="tree"]').click()`);
  await sleep(300);
  await ev(c, `document.querySelector('[data-skill="m1-1"][data-dim="0"]').click()`);
  await sleep(400);
  const off = await ev(c, `(() => { let s = {}; try { s = JSON.parse(localStorage.getItem('agent-skillbook-v1') || '{}'); } catch (e) {} return { on: document.querySelectorAll('#skill-m1-1 .light-btn.on').length, lights: s.lights, hint: document.querySelector('.save-hint').textContent }; })()`);
  log('offline after light', off);
  assert(off.on === 1 && off.lights['m1-1'] === 1, 'light saved locally while offline');
  assert(/已暂存/.test(off.hint), 'offline dirty hint');

  // 2) project task while offline
  await ev(c, `document.querySelector('[data-tab="lab"]').click()`);
  await sleep(300);
  await ev(c, `document.querySelector('[data-proj-task="proj-1:0"]').click()`);
  await sleep(350);
  log('offline after task', await ev(c, `(() => { const s = JSON.parse(localStorage.getItem('agent-skillbook-v1') || '{}'); return { tasks: s.projectTasks?.['proj-1'], checked: document.querySelector('[data-proj-task="proj-1:0"]')?.checked }; })()`));

  // 3) output record while offline
  await ev(c, `document.querySelector('[data-tab="tree"]').click()`);
  await sleep(300);
  await ev(c, `document.querySelector('[data-output-add="m1-1"]').click()`);
  await sleep(350);
  await ev(c, `(() => { document.getElementById('outType').value='文章'; document.getElementById('outDate').value='2026-12-29'; document.getElementById('outTitle').value='重连测试产出：离线暂存后自动补写'; document.getElementById('outUrl').value='https://example.com/persist'; document.getElementById('outNote').value='离线暂存备注'; document.getElementById('outSubmit').click(); })()`);
  await sleep(450);
  const afterOutput = await ev(c, `(() => { const s = JSON.parse(localStorage.getItem('agent-skillbook-v1') || '{}'); return { outputs: s.outputs?.length, title: s.outputs?.[0]?.title, tab: document.getElementById('tabCountOutputs')?.textContent, hint: document.querySelector('.save-hint').textContent }; })()`);
  log('offline after output', afterOutput);
  assert(afterOutput.outputs === 1 && afterOutput.tab === '1', 'output saved locally while offline');

  // 4) start KB service, wait auto-reconnect & auto-flush
  await startServer();
  const hint = await waitHint(c, /已连接知识库/, 12000);
  log('reconnected hint', hint);
  await sleep(300);
  let st = await apiState();
  log('kb after reconnect', { lights: st.lights, tasks: st.projectTasks, outputs: st.outputs.map(o => o.title) });
  assert(st.lights['m1-1'] === 1, 'light flushed to KB after reconnect');
  assert(st.projectTasks['proj-1'] && st.projectTasks['proj-1'][0] === true, 'project task flushed to KB');
  assert(st.outputs.length === 1 && st.outputs[0].title === '重连测试产出：离线暂存后自动补写', 'output flushed to KB');
  assert(fs.readFileSync(jsonPath, 'utf8').includes('重连测试产出：离线暂存后自动补写'), 'KB JSON contains output');
  assert(fs.readFileSync(mdPath, 'utf8').includes('重连测试产出：离线暂存后自动补写') && fs.readFileSync(mdPath, 'utf8').includes('离线暂存备注'), 'KB MD contains output');
  log('kb files', { jsonBytes: fs.statSync(jsonPath).size, mdBytes: fs.statSync(mdPath).size });

  // 5) online edits save immediately
  await ev(c, `(() => { document.getElementById('outType').value='视频'; document.getElementById('outDate').value='2026-12-29'; document.getElementById('outTitle').value='在线新增产出：实时写入'; document.getElementById('outUrl').value=''; document.getElementById('outNote').value='在线备注'; document.getElementById('outSubmit').click(); })()`);
  await sleep(700);
  st = await apiState();
  log('online edit', { outputs: st.outputs.map(o => o.title), uiCards: await ev(c, `document.querySelectorAll('.output-card').length`) });
  assert(st.outputs.length === 2 && st.outputs.some(o => o.title === '在线新增产出：实时写入'), 'online edit saved immediately');
  assert(fs.readFileSync(mdPath, 'utf8').includes('在线新增产出：实时写入'), 'KB MD updated online');

  // 6) reload with localStorage cleared -> restored from KB
  await ev(c, `localStorage.clear()`);
  await c.send('Page.reload', {});
  await waitReady(c); await sleep(500);
  await waitHint(c, /已连接知识库/);
  await ev(c, `document.querySelector('[data-tab="tree"]').click()`);
  await sleep(350);
  const restored = await ev(c, `({ on: document.querySelectorAll('#skill-m1-1 .light-btn.on').length, outCount: document.getElementById('tabCountOutputs')?.textContent, hint: document.querySelector('.save-hint').textContent })`);
  log('restored from KB', restored);
  assert(restored.on === 1 && restored.outCount === '2', 'UI restored from KB');
  await ev(c, `document.querySelector('[data-tab="lab"]').click()`);
  await sleep(300);
  log('restored task', { checked: await ev(c, `document.querySelector('[data-proj-task="proj-1:0"]')?.checked`) });
  assert(await ev(c, `document.querySelector('[data-proj-task="proj-1:0"]')?.checked`) === true, 'project task restored');

  const errs = { exceptions: [...c.events.exceptions], logs: [...c.events.logs], console: [...c.events.console] };
  log('standalone errors', errs);
  c.close(); await closeTarget(info.id);
  return errs;
}

async function embeddedPreview() {
  harness = http.createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.url && req.url.startsWith('/book')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(fs.readFileSync(bookPath));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><meta charset="utf-8"><title>preview-harness</title><style>html,body{margin:0;padding:0}iframe{display:block;border:0;width:1200px;height:900px}</style><iframe id="preview" sandbox="allow-scripts" src="/book"></iframe>');
  });
  await new Promise(r => harness.listen(8812, '127.0.0.1', r));

  const info = await newTarget();
  const pc = await connect(info.webSocketDebuggerUrl);
  await pc.send('Page.enable'); await pc.send('Runtime.enable');
  await pc.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
  await pc.send('Page.navigate', { url: 'http://127.0.0.1:8812/' });
  let frameInfo = null;
  for (let i = 0; i < 80; i++) {
    const all = await (await fetch(`${CDP}/json/list`)).json();
    frameInfo = all.find(t => t.type === 'iframe' && /\/book/.test(t.url));
    if (frameInfo) break;
    await sleep(120);
  }
  if (!frameInfo) throw new Error('iframe target not found');
  let c = null;
  for (let i = 0; i < 20; i++) {
    try { c = await connect(frameInfo.webSocketDebuggerUrl); break; } catch { await sleep(200); }
  }
  if (!c) throw new Error('iframe ws connect failed');
  await c.send('Runtime.enable'); await c.send('Log.enable');
  await sleep(500);
  const initial = await ev(c, `({ embedded: document.body.classList.contains('is-embed'), hint: document.querySelector('.save-hint')?.textContent, banner: document.getElementById('embedBanner')?.hidden, storage: (() => { try { localStorage.setItem('__probe','1'); localStorage.removeItem('__probe'); return true; } catch (e) { return false; } })(), tabCount: document.getElementById('tabCountOutputs')?.textContent })`);
  log('embedded initial', initial);
  assert(initial.embedded === true && initial.storage === false && initial.banner === false, 'embedded sandbox detected, localStorage blocked');
  await waitHint(c, /已连接知识库/);

  await ev(c, `document.querySelector('[data-tab="tree"]').click()`);
  await sleep(350);
  await ev(c, `document.querySelector('[data-skill="m2-1"][data-dim="0"]').click()`);
  await sleep(600);
  let st = await apiState();
  log('embedded after light', { m21: st.lights['m2-1'], m11: st.lights['m1-1'] });
  assert(st.lights['m2-1'] === 1, 'embedded light saved to KB');

  await ev(c, `document.querySelector('[data-output-add="m2-1"]').click()`);
  await sleep(350);
  log('embedded form opened', await ev(c, `({ form: !!document.getElementById('outputForm'), skill: document.getElementById('outSkill')?.value, activeTab: document.querySelector('.tab.active')?.dataset.tab })`));
  await ev(c, `(() => { document.getElementById('outType').value='项目'; document.getElementById('outDate').value='2026-12-29'; document.getElementById('outTitle').value='预览内产出：沙箱直写知识库'; document.getElementById('outUrl').value='https://example.com/embed'; document.getElementById('outNote').value='嵌入预览备注'; document.getElementById('outSubmit').click(); })()`);
  await sleep(700);
  log('embedded after submit', await ev(c, `({ cards: document.querySelectorAll('.output-card').length, toast: document.getElementById('toast')?.textContent, activeTab: document.querySelector('.tab.active')?.dataset.tab, stored: (() => { try { return JSON.parse(localStorage.getItem('agent-skillbook-v1') || '{}').outputs?.length; } catch (e) { return 'blocked'; } })() })`));
  log('embedded console events', { exceptions: c.events.exceptions, logs: c.events.logs, console: c.events.console });
  st = await apiState();
  log('embedded after output', { outputs: st.outputs.map(o => o.title) });
  assert(st.outputs.length === 3 && st.outputs.some(o => o.title === '预览内产出：沙箱直写知识库'), 'embedded output saved to KB');
  const md = fs.readFileSync(mdPath, 'utf8');
  assert(md.includes('预览内产出：沙箱直写知识库') && md.includes('重连测试产出：离线暂存后自动补写'), 'MD has both outputs after embedded save');

  // reload sandbox preview with localStorage blocked -> restored from KB
  const oldId = frameInfo.id;
  await pc.send('Page.reload', {});
  await sleep(800);
  let frameInfo2 = null;
  for (let i = 0; i < 80; i++) {
    const all = await (await fetch(`${CDP}/json/list`)).json();
    frameInfo2 = all.find(t => t.type === 'iframe' && /\/book/.test(t.url) && t.id !== oldId);
    if (frameInfo2) break;
    await sleep(120);
  }
  if (!frameInfo2) throw new Error('reloaded iframe target not found');
  let c2 = null;
  for (let i = 0; i < 20; i++) {
    try { c2 = await connect(frameInfo2.webSocketDebuggerUrl); break; } catch { await sleep(200); }
  }
  if (!c2) throw new Error('reloaded iframe ws connect failed');
  await c2.send('Runtime.enable'); await c2.send('Log.enable');
  await sleep(700);
  await waitHint(c2, /已连接知识库/);
  const restored = await ev(c2, `({ embedded: document.body.classList.contains('is-embed'), outCount: document.getElementById('tabCountOutputs')?.textContent, hint: document.querySelector('.save-hint')?.textContent, storage: (() => { try { localStorage.setItem('__probe','1'); localStorage.removeItem('__probe'); return true; } catch (e) { return false; } })() })`);
  log('embedded reloaded from KB', restored);
  assert(restored.outCount === '3' && restored.embedded === true && restored.storage === false, 'embedded UI restored from KB after reload');
  await ev(c2, `document.querySelector('[data-tab="tree"]').click()`);
  await sleep(350);
  const lit = await ev(c2, `document.querySelectorAll('#skill-m2-1 .light-btn.on').length`);
  log('embedded lights after reload', { m21: lit });
  assert(lit === 1, 'embedded light restored from KB');
  const errs = { exceptions: [...c2.events.exceptions], logs: [...c2.events.logs], console: [...c2.events.console] };
  log('embedded errors', errs);
  c.close(); c2.close(); pc.close(); await closeTarget(info.id);
  return errs;
}

async function main() {
  if (!(await listenFree(8799))) throw new Error('端口 8799 已有服务在运行，为避免影响真实知识库，测试中止');
  // close stale targets from previous runs so they cannot sync over this test
  for (const t of await (await fetch(`${CDP}/json/list`)).json()) {
    if (t.type === 'page' && t.id) await closeTarget(t.id);
  }
  await sleep(300);
  fs.mkdirSync(kbDir, { recursive: true });
  for (const f of [jsonPath, mdPath]) if (fs.existsSync(f)) fs.unlinkSync(f);
  const errs1 = await standaloneOfflineThenOnline();
  const errs2 = await embeddedPreview();
  log('all passed', true);
  fs.writeFileSync(path.join(here, 'persist-test-results.json'), JSON.stringify({ results, errors: { standalone: errs1, embedded: errs2 } }, null, 2));
  console.log('ALL PERSIST TESTS PASSED');
}

try {
  await main();
} catch (e) {
  console.error('FAIL', e.stack || e);
  try { fs.writeFileSync(path.join(here, 'persist-test-results.json'), JSON.stringify({ results, error: String(e.stack || e) }, null, 2)); } catch { }
  process.exitCode = 1;
} finally {
  try { if (child) child.kill(); } catch { }
  try { if (harness) harness.close(); } catch { }
  await sleep(300);
  process.exit(process.exitCode || 0);
}
