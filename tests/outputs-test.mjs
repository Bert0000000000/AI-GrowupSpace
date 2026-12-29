import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const pageUrl = 'http://127.0.0.1:8799/';
const testRoot = path.join(root, '.tmp', 'agent-skillbook-test-root');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const log = (label, val) => { results.push({ label, val }); console.log(label, JSON.stringify(val)); };
function assert(cond, msg) { if (!cond) throw new Error('ASSERT: ' + msg); }

async function newPage() {
  const res = await fetch('http://127.0.0.1:9333/json/new?about:blank', { method: 'PUT' });
  return res.json();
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
    ws.onerror = () => reject(new Error('websocket error'));
  });
}
async function waitReady(c) {
  for (let i = 0; i < 80; i++) {
    await sleep(120);
    const r = await c.send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true }).catch(() => null);
    if (r && r.result && r.result.value === 'complete') return;
  }
  throw new Error('page not ready');
}
async function waitKb(c, ev) {
  for (let i = 0; i < 40; i++) {
    await sleep(120);
    const status = await ev(`({hint:document.querySelector('.save-hint')?.innerText, kb:typeof kbOnline!=='undefined'})`).catch(() => null);
    if (status && /已连接/.test(status.hint || '')) return;
  }
  throw new Error('KB not connected');
}

async function main() {
  const health = await (await fetch('http://127.0.0.1:8799/api/health')).json();
  if (!health.testMode) throw new Error('安全保护：请先停止真实知识库服务，并用 AGENT_SKILLBOOK_ROOT 指向隔离测试目录启动测试服务，再运行本测试。');
  fs.mkdirSync(path.join(testRoot, '1-知识库', '技术', 'Agent 学习'), { recursive: true });
  for (const f of ['Agent 技能书-产出与点亮记录.json', 'Agent 技能书-产出与点亮记录.md']) {
    const fp = path.join(testRoot, '1-知识库', '技术', 'Agent 学习', f);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
  }
  // 仅测试根目录上的服务：显式 reset=1 清空并换 epoch（避免旧页面把过期状态写回）
  await fetch('http://127.0.0.1:8799/api/records?reset=1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });

  const info = await newPage();
  const c = await connect(info.webSocketDebuggerUrl);
  await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Log.enable'); await c.send('DOM.enable');
  await c.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await c.send('Page.navigate', { url: pageUrl });
  await waitReady(c); await sleep(500);
  const ev = async expr => {
    const r = await c.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''));
    return r.result.value;
  };
  async function shot(name, opts = {}) {
    let clip;
    if (opts.full) {
      const m = await c.send('Page.getLayoutMetrics');
      const h = Math.min(Math.ceil(m.cssContentSize.height), opts.maxHeight || 2600);
      clip = { x: 0, y: 0, width: opts.width || 1440, height: h, scale: 1 };
    }
    const params = { format: 'png', captureBeyondViewport: !!clip, fromSurface: true };
    if (clip) params.clip = clip;
    const r = await c.send('Page.captureScreenshot', params);
    const file = path.join(here, name);
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    console.log('shot', name, fs.statSync(file).size);
  }
  const apiState = async () => (await (await fetch('http://127.0.0.1:8799/api/records')).json()).state;
  const mdPath = path.join(testRoot, '1-知识库', '技术', 'Agent 学习', 'Agent 技能书-产出与点亮记录.md');
  const jsonPath = path.join(testRoot, '1-知识库', '技术', 'Agent 学习', 'Agent 技能书-产出与点亮记录.json');

  await ev('localStorage.clear()');
  await c.send('Page.reload', {});
  await waitReady(c); await sleep(400); await waitKb(c, ev);
  log('initial', await ev(`({tabs:[...document.querySelectorAll('.tab')].map(b=>b.innerText.replace(/\\n/g,' ')), hint:document.querySelector('.save-hint').innerText, kbStatus:document.querySelector('.kb-on-text')?.innerText||null, outputs:document.querySelectorAll('.output-card').length})`));
  assert((await ev(`document.querySelectorAll('.tab').length`)) === 7, '7 tabs');

  // Tree -> add output button on m1-1
  await ev(`document.querySelector('[data-tab="tree"]').click()`);
  await sleep(300);
  log('tree add button', await ev(`({count:document.querySelectorAll('[data-output-add]').length, first:document.querySelector('[data-output-add="m1-1"]')?.innerText})`));
  assert((await ev(`document.querySelectorAll('[data-output-add]').length`)) === 56, '56 output buttons');
  await ev(`document.querySelector('[data-output-add="m1-1"]').click()`);
  await sleep(350);
  log('opened form', await ev(`({hash:location.hash, active:document.querySelector('.tab.active')?.dataset.tab, skill:document.getElementById('outSkill')?.value, focused:document.activeElement?.id, h1:document.querySelector('h1')?.innerText})`));
  assert((await ev(`document.getElementById('outSkill').value`)) === 'm1-1', 'skill preselect');
  assert((await ev(`document.activeElement.id`)) === 'outTitle', 'title focus');

  // fill and submit output 1
  await ev(`(()=>{document.getElementById('outType').value='分享'; document.getElementById('outTitle').value='测试产出：Agent 循环第一讲'; document.getElementById('outUrl').value='https://mp.weixin.qq.com/s/example-test'; document.getElementById('outDate').value='2026-12-29'; document.getElementById('outNote').value='公众号首篇 | 测试备注'; document.getElementById('outputForm').requestSubmit();})()`);
  await sleep(650);
  log('after add', await ev(`({outputs:document.querySelectorAll('.output-card').length, count:document.getElementById('outputResultCount')?.innerText, tabCount:document.getElementById('tabCountOutputs')?.innerText, title:document.querySelector('.oc-title')?.innerText, type:document.querySelector('.output-card .out-type')?.innerText, skill:document.querySelector('.oc-skill')?.innerText, stored:JSON.parse(localStorage.getItem('agent-skillbook-v1')||'{}').outputs?.length})`));
  assert((await ev(`document.querySelectorAll('.output-card').length`)) === 1, '1 output card');
  let st = await apiState();
  log('kb after add', { outputs: st.outputs.length, title: st.outputs[0]?.title, lights: st.lights });
  assert(st.outputs.length === 1 && st.outputs[0].title === '测试产出：Agent 循环第一讲', 'KB saved output');
  await sleep(150);
  assert(fs.readFileSync(mdPath, 'utf8').includes('测试产出：Agent 循环第一讲'), 'MD has output');
  assert(fs.readFileSync(jsonPath, 'utf8').includes('example-test'), 'JSON has output');
  await shot('shot-outputs-form.png', { full: false });

  // card skill button jumps to tree and shows output count
  await ev(`document.querySelector('[data-output-skill]').click()`);
  await sleep(500);
  log('output -> tree', await ev(`({hash:location.hash, active:document.querySelector('.tab.active')?.dataset.tab, card:!!document.getElementById('skill-m1-1'), countText:document.querySelector('#skill-m1-1 .sc-output-count')?.innerText, item:document.querySelector('#skill-m1-1 .sd-output-item')?.innerText})`));
  assert(/已记录 1 条产出/.test(await ev(`document.querySelector('#skill-m1-1 .sc-output-count').innerText`)), 'card shows output count');
  assert((await ev(`document.querySelector('#skill-m1-1 .sd-output-item')?.textContent || ''`)).includes('测试产出：Agent 循环第一讲'), 'detail lists output');
  // toggle 作品 light => save to KB
  await ev(`document.querySelector('[data-skill="m1-1"][data-dim="2"]').click()`);
  await sleep(600);
  st = await apiState();
  log('kb after light', { light: st.lights['m1-1'], outputs: st.outputs.length });
  assert(st.lights['m1-1'] === 4, 'KB saved light');
  await ev(`document.querySelector('#skill-m1-1 details').open = true; document.getElementById('skill-m1-1').scrollIntoView({block:'start'}); window.scrollBy(0,-120);`);
  await sleep(350);
  await shot('shot-tree-output.png', { full: false });

  // back to outputs, filter no match and clear
  await ev(`document.querySelector('[data-tab="outputs"]').click()`);
  await sleep(300);
  log('back outputs', await ev(`({formTitle:document.getElementById('outputForm')?!!1:false, skill:document.getElementById('outSkill')?.value, count:document.querySelectorAll('.output-card').length})`));
  await ev(`document.querySelector('[data-output-type="视频"]').click()`);
  await sleep(200);
  log('filter video empty', await ev(`({cards:document.querySelectorAll('.output-card').length, empty:document.querySelector('.empty-state')?.innerText, count:document.getElementById('outputResultCount').innerText})`));
  await ev(`document.querySelector('[data-output-type="all"]').click()`);
  await sleep(150);
  // add second output via form (no URL)
  await ev(`(()=>{document.getElementById('outSkill').value='m2-1'; document.getElementById('outType').value='视频'; document.getElementById('outTitle').value='测试产出：第二条视频'; document.getElementById('outUrl').value=''; document.getElementById('outNote').value='无链接测试'; document.getElementById('outputForm').requestSubmit();})()`);
  await sleep(550);
  log('after second add', await ev(`({cards:document.querySelectorAll('.output-card').length, tabCount:document.getElementById('tabCountOutputs').innerText, noUrl:document.querySelector('.oc-no-url')?.innerText})`));
  assert((await ev(`document.querySelectorAll('.output-card').length`)) === 2, '2 outputs');
  // delete second
  await ev(`document.querySelectorAll('[data-output-del]')[0].click()`);
  await sleep(550);
  st = await apiState();
  log('after delete', { uiCards: await ev(`document.querySelectorAll('.output-card').length`), kbOutputs: st.outputs.length, kbTitle: st.outputs[0]?.title, tabCount: await ev(`document.getElementById('tabCountOutputs').innerText`) });
  assert(st.outputs.length === 1, 'KB deleted output');

  // export via blobs
  await ev(`(()=>{window.__blobs=[];window.__dl=[];const orig=URL.createObjectURL.bind(URL);URL.createObjectURL=b=>{window.__blobs.push(b);return orig(b);};const origClick=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){window.__dl.push(this.download);};window.__restoreExport=()=>{URL.createObjectURL=orig;HTMLAnchorElement.prototype.click=origClick;};})()`);
  await ev(`document.querySelector('[data-action="export-json"]').click(); document.querySelector('[data-action="export-md"]').click();`);
  await sleep(250);
  const exp = await ev(`(async()=>{const b=window.__blobs;return {names:window.__dl,types:b.map(x=>x.type),sizes:b.map(x=>x.size),json:(await b[0].text()).slice(0,400),md:(await b[1].text())};})()`);
  log('exports', { names: exp.names, types: exp.types, sizes: exp.sizes, jsonHasOutputs: exp.json.includes('outputs'), mdHasSection: exp.md.includes('## 四、产出记录'), mdHasTitle: exp.md.includes('测试产出：Agent 循环第一讲') });
  assert(exp.json.includes('outputs') && exp.md.includes('测试产出：Agent 循环第一讲'), 'exports include outputs');
  await ev(`window.__restoreExport()`);

  // import JSON with outputs
  const importPath = path.join(here, 'test-outputs-import.json');
  fs.writeFileSync(importPath, JSON.stringify({ lights: { 'm2-1': 15 }, projectTasks: { 'proj-1': [true, false, false, false] }, outputs: [{ id: 'out-import-1', skillId: 'm2-1', type: '文章', title: '导入测试产出', url: 'https://example.com/a', date: '2026-12-28', note: '导入备注' }] }));
  await ev(`window.confirm = () => true;`);
  const doc = await c.send('DOM.getDocument', { depth: 2 });
  const node = await c.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#importFile' });
  await c.send('DOM.setFileInputFiles', { nodeId: node.nodeId, files: [importPath] });
  await sleep(700);
  log('import ui', await ev(`({outputs:document.querySelectorAll('.output-card').length, title:document.querySelector('.oc-title')?.innerText, tabCount:document.getElementById('tabCountOutputs').innerText})`));
  st = await apiState();
  log('import kb', { outputs: st.outputs.length, title: st.outputs[0]?.title, light: st.lights['m2-1'], tasks: st.projectTasks['proj-1'] });
  assert(st.outputs.length === 1 && st.outputs[0].title === '导入测试产出' && st.lights['m2-1'] === 15, 'import synced to KB');

  // reload with localStorage cleared -> page restores from KB
  await ev('localStorage.clear()');
  await c.send('Page.reload', {});
  await waitReady(c); await sleep(450); await waitKb(c, ev);
  log('restore from kb', await ev(`({hash:location.hash, outputs:document.querySelectorAll('.output-card').length, title:document.querySelector('.oc-title')?.innerText, tabCount:document.getElementById('tabCountOutputs').innerText, hint:document.querySelector('.save-hint').innerText, stored:JSON.parse(localStorage.getItem('agent-skillbook-v1')||'{}').outputs?.length})`));
  assert((await ev(`document.querySelectorAll('.output-card').length`)) === 1, 'KB state restored');
  await shot('shot-outputs.png', { full: true, maxHeight: 1800 });

  // mobile
  await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await c.send('Page.reload', {});
  await waitReady(c); await sleep(600); await waitKb(c, ev);
  log('mobile outputs', await ev(`({scrollW:document.documentElement.scrollWidth, innerW:window.innerWidth, cards:document.querySelectorAll('.output-card').length, formW:document.getElementById('outputFormCard')?.getBoundingClientRect().width})`));
  assert((await ev(`document.documentElement.scrollWidth`)) <= 390, 'mobile no horizontal overflow');
  await shot('shot-mobile-outputs.png', { full: true, maxHeight: 2000, width: 390 });

  log('errors', { exceptions: c.events.exceptions, logs: c.events.logs, console: c.events.console });
  c.close();
  fs.writeFileSync(path.join(here, 'outputs-test-results.json'), JSON.stringify({ results, errors: c.events }, null, 2));
  console.log('ALL OUTPUT TESTS PASSED');
}
main().catch(e => { console.error('FAIL', e.stack || e); try { fs.writeFileSync(path.join(here, 'outputs-test-results.json'), JSON.stringify({ results, error: String(e.stack || e) }, null, 2)); } catch (_) {} process.exit(1); });
