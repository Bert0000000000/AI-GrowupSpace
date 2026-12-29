// 防旧页面回写 / 重置后仍可离线恢复 的浏览器回归。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CDP = 'http://127.0.0.1:9333';
const BASE = 'http://127.0.0.1:8799';
const API = BASE + '/api/records';
const results = [];
const log = (label, val) => { results.push({ label, val }); console.log(label, JSON.stringify(val)); };
function assert(c, msg) { if (!c) throw new Error('ASSERT: ' + msg); }
const reset = async () => (await (await fetch(API + '?reset=1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json());
const state = async () => (await (await fetch(API)).json()).state;

async function newTarget() {
  const res = await fetch(`${CDP}/json/new?about:blank`, { method: 'PUT' });
  return res.json();
}
function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    const events = { exceptions: [], console: [] };
    let seq = 0;
    ws.onopen = () => resolve({
      events,
      send(method, params = {}) { return new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); }); },
      close() { try { ws.close(); } catch (e) {} },
    });
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id); pending.delete(m.id);
        if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result);
      } else if (m.method === 'Runtime.exceptionThrown') {
        events.exceptions.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description || ''));
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        events.console.push(m.params.args.map(a => a.value || a.description).join(' '));
      }
    };
    ws.onerror = () => reject(new Error('websocket error'));
  });
}
async function ev(c, expr) {
  const r = await c.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''));
  return r.result.value;
}
async function waitFor(fn, timeout = 8000, interval = 120, label = 'condition') {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    try { last = await fn(); if (last) return last; } catch (e) { last = e.message; }
    await sleep(interval);
  }
  throw new Error('timeout waiting for ' + label + '; last=' + JSON.stringify(last));
}
async function reload(c) {
  await ev(c, 'window.__testMarker = 1');
  await c.send('Page.reload', {});
  await waitFor(async () => (await ev(c, 'document.readyState')) === 'complete' && (await ev(c, 'window.__testMarker')) !== 1, 8000, 100, 'reload');
  await waitFor(async () => /已连接知识库/.test(await ev(c, "document.querySelector('.save-hint')?.textContent || ''")), 8000, 120, 'kb connected');
  await sleep(500);
}

const info = await newTarget();
const c = await connect(info.webSocketDebuggerUrl);
await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Log.enable');
await c.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await c.send('Page.navigate', { url: BASE + '/' });
await waitFor(async () => (await ev(c, 'document.readyState')) === 'complete', 8000, 100, 'initial ready');
await waitFor(async () => /已连接知识库/.test(await ev(c, "document.querySelector('.save-hint')?.textContent || ''")), 8000, 120, 'initial kb connected');

// 用例 A：服务端刚被重置，浏览器 localStorage 仍留着重置前的旧进度（时间早于重置）
const resetA = await reset();
const stale = { version: 2, lights: { 'm1-1': 15 }, projectTasks: {}, outputs: [{ id: 'out-stale-1', skillId: 'm1-1', type: '分享', title: '过期测试记录', url: '', date: '2026-12-29', note: '' }], updatedAt: '2026-12-29T01:00:00.000Z' };
await ev(c, `localStorage.setItem('agent-skillbook-v1', ${JSON.stringify(JSON.stringify(stale))})`);
await reload(c);
await sleep(900);
const aUi = await ev(c, `({outputs:document.querySelectorAll('.output-card').length, tabCount:document.getElementById('tabCountOutputs')?.textContent, lit:document.getElementById('tabCountTree')?.textContent, hint:document.querySelector('.save-hint')?.textContent})`);
const aSrv = await state();
const aLocal = await ev(c, `JSON.parse(localStorage.getItem('agent-skillbook-v1')||'{}')`);
log('A stale local older than reset', { ui: aUi, server: { outputs: aSrv.outputs.length, lights: aSrv.lights, epoch: aSrv.epoch }, local: { lights: aLocal.lights, outputs: aLocal.outputs?.length, epoch: aLocal.epoch } });
assert(aUi.outputs === 0 && aUi.tabCount === '0' && aUi.lit === '0/224', 'stale UI replaced by empty server state');
assert(aSrv.outputs.length === 0 && Object.keys(aSrv.lights).length === 0, 'stale local state was NOT pushed to server');
assert(aSrv.epoch === resetA.epoch && aLocal.epoch === resetA.epoch, 'client stored new epoch');

// 用例 B：重置之后离线产生的新进度（时间晚于重置）仍应自动补写
const resetB = await reset();
const afterReset = new Date(Date.parse(resetB.savedAt) + 5000).toISOString();
const newer = { version: 2, lights: { 'm2-1': 1 }, projectTasks: {}, outputs: [], updatedAt: afterReset };
await ev(c, `localStorage.setItem('agent-skillbook-v1', ${JSON.stringify(JSON.stringify(newer))})`);
await reload(c);
await waitFor(async () => (await state()).lights['m2-1'] === 1, 5000, 150, 'newer local progress pushed');
const bSrv = await state();
const bUi = await ev(c, `({outputs:document.querySelectorAll('.output-card').length, lit:document.getElementById('tabCountTree')?.textContent, hint:document.querySelector('.save-hint')?.textContent})`);
log('B newer offline progress after reset', { serverLights: bSrv.lights, serverEpoch: bSrv.epoch, ui: bUi });
assert(bSrv.lights['m2-1'] === 1 && bSrv.epoch === resetB.epoch, 'newer local progress recovered after reset');
assert(bUi.lit === '1/224', 'recovered light visible in UI');

// 用例 C：页面已连接旧 epoch，在打开期间服务端被重置，用户继续操作也不能把旧进度写回
const resetC = await reset();
await reload(c);
await ev(c, `document.querySelector('[data-tab="tree"]').click()`);
await sleep(300);
await ev(c, `document.querySelector('[data-skill="m3-1"][data-dim="0"]').click()`);
await waitFor(async () => (await state()).lights['m3-1'] === 1, 5000, 150, 'pre-reset light saved');
const before = await state();
const resetD = await reset();
await ev(c, `document.querySelector('[data-skill="m3-1"][data-dim="1"]').click()`);
await waitFor(async () => {
  const ls = await ev(c, `JSON.parse(localStorage.getItem('agent-skillbook-v1')||'{}')`);
  const hint = await ev(c, "document.querySelector('.save-hint')?.textContent || ''");
  return ls.epoch === resetD.epoch && /已连接知识库/.test(hint) && !ls.lights['m3-1'];
}, 8000, 150, 'stale page reconciled to new epoch');
await sleep(700);
const cSrv = await state();
const cUi = await ev(c, `({lit:document.getElementById('tabCountTree')?.textContent, outputs:document.getElementById('tabCountOutputs')?.textContent, hint:document.querySelector('.save-hint')?.textContent})`);
log('C page survives reset then user clicks', { before: { epoch: before.epoch, m31: before.lights['m3-1'] }, after: { serverEpoch: cSrv.epoch, lights: cSrv.lights, outputs: cSrv.outputs.length, ui: cUi } });
assert(cSrv.epoch === resetD.epoch && Object.keys(cSrv.lights).length === 0 && cSrv.outputs.length === 0, 'stale open page cannot resurrect old progress after reset');
assert(cUi.lit === '0/224' && cUi.hint.includes('已连接知识库'), 'stale page snapped back to empty server state and reconnected');

log('errors', c.events);
assert(c.events.exceptions.length === 0, 'no runtime exceptions');
fs.writeFileSync(path.join(here, 'reset-protect-test-results.json'), JSON.stringify({ results, errors: c.events }, null, 2));
c.close();
console.log('ALL RESET PROTECT TESTS PASSED');
