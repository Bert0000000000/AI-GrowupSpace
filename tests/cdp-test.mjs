import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const pageUrl = pathToFileURL(path.join(root, 'Agent技能书.html')).href;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function newPage() {
  const res = await fetch('http://127.0.0.1:9333/json/new?about:blank', { method: 'PUT' });
  const info = await res.json();
  return info;
}
function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    const events = { exceptions: [], logs: [], console: [] };
    let seq = 0;
    ws.onopen = () => resolve({
      events,
      send(method, params = {}) {
        return new Promise((res, rej) => {
          const id = ++seq;
          pending.set(id, { res, rej });
          ws.send(JSON.stringify({ id, method, params }));
        });
      },
      close() { try { ws.close(); } catch (e) {} },
    });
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
    ws.onerror = e => reject(new Error('websocket error'));
  });
}

async function main() {
  const health = await fetch('http://127.0.0.1:8799/api/health').then(r => r.ok).catch(() => false);
  if (health) throw new Error('安全保护：端口 8799 有知识库服务在运行；本测试会操作 localStorage 并可能触发自动保存，请先停止服务再运行。');
  const info = await newPage();
  const c = await connect(info.webSocketDebuggerUrl);
  await c.send('Page.enable');
  await c.send('Runtime.enable');
  await c.send('Log.enable');
  await c.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await c.send('Page.navigate', { url: pageUrl });
  for (let i = 0; i < 60; i++) {
    await sleep(150);
    const r = await c.send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true }).catch(() => null);
    if (r && r.result && r.result.value === 'complete') break;
  }
  await sleep(500);
  const ev = async expr => {
    const r = await c.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''));
    return r.result.value;
  };
  async function shot(name, opts = {}) {
    let clip;
    if (opts.full) {
      const metrics = await c.send('Page.getLayoutMetrics');
      const h = Math.min(Math.ceil(metrics.cssContentSize.height), opts.maxHeight || 2400);
      clip = { x: 0, y: 0, width: 1440, height: h, scale: 1 };
    }
    const params = { format: 'png', captureBeyondViewport: !!clip, fromSurface: true };
    if (clip) params.clip = clip;
    const r = await c.send('Page.captureScreenshot', params);
    const file = path.join(here, name);
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    console.log('shot', name, fs.statSync(file).size);
  }
  const log = (label, val) => console.log(label, JSON.stringify(val));

  await ev('localStorage.clear()');
  await c.send('Page.reload', {});
  await sleep(700);
  log('title', await ev('document.title'));
  log('overview', await ev(`({h1:document.querySelector('h1')?.innerText, tabs:[...document.querySelectorAll('.tab')].map(b=>b.innerText.replace(/\\n/g,' ')), skills:document.querySelectorAll('.skill-card').length, panels:document.querySelectorAll('.domain-card').length, scrollW:document.documentElement.scrollWidth, innerW:window.innerWidth, bodyH:document.body.scrollHeight, ls: (()=>{try{return localStorage.length}catch(e){return String(e)}})()})`));
  await shot('shot-overview.png', { full: true, maxHeight: 2600 });

  // tree
  await ev(`document.querySelector('[data-tab="tree"]').click()`);
  await sleep(350);
  log('tree', await ev(`({cards:document.querySelectorAll('.skill-card').length, groups:document.querySelectorAll('.skill-group').length, first:document.querySelector('.sc-title')?.innerText, lit:document.getElementById('treeLitCount')?.innerText, tabCount:document.getElementById('tabCountTree')?.innerText})`));
  // toggle 4 lights on m1-1
  for (let i = 0; i < 4; i++) await ev(`document.querySelector('[data-skill="m1-1"][data-dim="${i}"]').click()`);
  await sleep(150);
  log('after lights', await ev(`({mastered:document.querySelector('#skill-m1-1').classList.contains('mastered'), on:document.querySelectorAll('#skill-m1-1 .light-btn.on').length, lit:document.getElementById('treeLitCount').innerText, masteredCount:document.getElementById('treeMasteredCount').innerText, tabCount:document.getElementById('tabCountTree').innerText, groupCount:document.querySelector('[data-group-count="m1"]').innerText, stored:JSON.parse(localStorage.getItem('agent-skillbook-v1')||'{}').lights})`));
  await shot('shot-tree-top.png', { full: false });
  // open detail of first card and scroll to it
  await ev(`document.querySelector('#skill-m1-1 details').open = true; document.getElementById('skill-m1-1').scrollIntoView({block:'start'}); window.scrollBy(0,-120)`);
  await sleep(300);
  await shot('shot-tree-detail.png', { full: false });
  // filters: search
  await ev(`(()=>{const el=document.getElementById('treeSearch'); el.value='MCP'; el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await sleep(250);
  log('search MCP', await ev(`({cards:document.querySelectorAll('.skill-card').length, titles:[...document.querySelectorAll('.sc-title')].map(x=>x.innerText), count:document.getElementById('treeResultCount').innerText})`));
  await ev(`(()=>{const el=document.getElementById('treeSearch'); el.value='zzzzzz'; el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await sleep(200);
  log('search empty', await ev(`({cards:document.querySelectorAll('.skill-card').length, empty:!!document.querySelector('.empty-state'), text:document.querySelector('.empty-state')?.innerText})`));
  // reload persistence
  await c.send('Page.reload', {});
  await sleep(800);
  log('after reload', await ev(`({tab:location.hash, cards:document.querySelectorAll('.skill-card').length, mastered:document.querySelector('#skill-m1-1')?.classList.contains('mastered'), lit:document.getElementById('treeLitCount')?.innerText, search:document.getElementById('treeSearch')?.value})`));

  // map
  await ev(`document.querySelector('[data-tab="map"]').click()`);
  await sleep(500);
  log('map', await ev(`({canvas:(()=>{const c=document.getElementById('radarCanvas'); return c?[c.width,c.height,c.getBoundingClientRect().width,c.getBoundingClientRect().height]:null})(), domains:document.querySelectorAll('.domain-card').length, h1:document.querySelector('h1').innerText})`));
  await shot('shot-map.png', { full: true, maxHeight: 1300 });

  // path
  await ev(`document.querySelector('[data-tab="path"]').click()`);
  await sleep(350);
  log('path', await ev(`({phases:document.querySelectorAll('.phase-card').length, skills:document.querySelectorAll('.mini-skill').length, h1:document.querySelector('h1').innerText, scrollW:document.documentElement.scrollWidth})`));
  await shot('shot-path.png', { full: false });

  // lab
  await ev(`document.querySelector('[data-tab="lab"]').click()`);
  await sleep(350);
  await ev(`document.querySelector('[data-proj-task="proj-1:0"]').click()`);
  await sleep(150);
  log('lab', await ev(`({projects:document.querySelectorAll('.project-card').length, checked:document.querySelector('[data-proj-task="proj-1:0"]').checked, count:document.getElementById('labTaskCount').innerText, stored:JSON.parse(localStorage.getItem('agent-skillbook-v1')||'{}').projectTasks})`));
  await shot('shot-lab.png', { full: false });

  // library
  await ev(`document.querySelector('[data-tab="library"]').click()`);
  await sleep(350);
  log('library', await ev(`({cards:document.querySelectorAll('.res-card').length, sections:document.querySelectorAll('.lib-section').length, stats:document.getElementById('libResultCount')?.innerText})`));
  await shot('shot-library.png', { full: false });
  await ev(`document.querySelector('[data-lib-platform="github"]').click()`);
  await sleep(200);
  log('library github', await ev(`({cards:document.querySelectorAll('.res-card').length, first:document.querySelector('.res-title')?.innerText})`));

  // export JSON / Markdown (intercept blobs + anchor click so file:// stays intact)
  await ev(`(()=>{window.__blobs=[];window.__dl=[];const orig=URL.createObjectURL.bind(URL);URL.createObjectURL=b=>{window.__blobs.push(b);return orig(b);};const origClick=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){window.__dl.push(this.download);};window.__restoreExport=()=>{URL.createObjectURL=orig;HTMLAnchorElement.prototype.click=origClick;};})()`);
  await ev(`document.querySelector('[data-action="export-json"]').click(); document.querySelector('[data-action="export-md"]').click();`);
  await sleep(250);
  log('exports', await ev(`(async()=>{const b=window.__blobs;return {names:window.__dl,types:b.map(x=>x.type),sizes:b.map(x=>x.size),jsonHead:(await b[0].text()).slice(0,90),mdHead:(await b[1].text()).slice(0,80)};})()`));
  await ev(`window.__restoreExport()`);

  // import JSON via file input
  const importPath = path.join(here, 'test-import.json');
  fs.writeFileSync(importPath, JSON.stringify({ lights: { 'm1-2': 5, 'm2-1': 15 }, projectTasks: { 'proj-2': [true, false, true, false, false] } }));
  await c.send('DOM.enable');
  await ev(`window.confirm = () => true;`);
  const doc = await c.send('DOM.getDocument', { depth: 2 });
  const node = await c.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#importFile' });
  await c.send('DOM.setFileInputFiles', { nodeId: node.nodeId, files: [importPath] });
  await sleep(500);
  log('import', await ev(`({stored:JSON.parse(localStorage.getItem('agent-skillbook-v1')||'{}'), lit:document.getElementById('treeLitCount')?.innerText || document.getElementById('tabCountTree')?.innerText})`));
  await ev(`document.querySelector('[data-tab="tree"]').click()`);
  await sleep(250);
  log('import ren', await ev(`({lit:document.getElementById('treeLitCount')?.innerText, mastered:document.getElementById('treeMasteredCount')?.innerText, m2:document.querySelector('#skill-m2-1')?.classList.contains('mastered'), tab:document.getElementById('tabCountTree')?.innerText})`));

  // mobile
  await ev('localStorage.clear()');
  await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await c.send('Page.navigate', { url: pageUrl + '#overview' });
  await sleep(350);
  await c.send('Page.reload', {});
  await sleep(900);
  log('mobile overview', await ev(`({scrollW:document.documentElement.scrollWidth, innerW:window.innerWidth, bodyH:document.body.scrollHeight, h1:document.querySelector('h1')?.innerText})`));
  await shot('shot-mobile-overview.png', { full: false });
  await ev(`document.querySelector('[data-tab="tree"]').click()`);
  await sleep(350);
  log('mobile tree', await ev(`({scrollW:document.documentElement.scrollWidth, innerW:window.innerWidth, cards:document.querySelectorAll('.skill-card').length})`));
  await shot('shot-mobile-tree.png', { full: false });
  await ev(`document.querySelector('[data-tab="path"]').click()`);
  await sleep(350);
  log('mobile path', await ev(`({scrollW:document.documentElement.scrollWidth, innerW:window.innerWidth, circleWm:getComputedStyle(document.querySelector('.phase-node .circle')).writingMode})`));
  await shot('shot-mobile-path.png', { full: false });

  log('errors', { exceptions: c.events.exceptions, logs: c.events.logs, console: c.events.console });
  c.close();
}
main().catch(e => { console.error('FAIL', e.stack || e); process.exit(1); });
