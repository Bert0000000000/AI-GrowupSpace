import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const bookPath = path.join(root, 'Agent技能书.html');
const standaloneUrl = pathToFileURL(bookPath).href;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CDP = 'http://127.0.0.1:9333';

const server = http.createServer((req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.url && req.url.startsWith('/book')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(bookPath));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end('<!doctype html><meta charset="utf-8"><title>sandbox-harness</title><style>html,body{margin:0;padding:0}iframe{display:block;border:0;width:1200px;height:900px}</style><iframe id="preview" sandbox="allow-scripts" src="/book"></iframe>');
});
await new Promise(r => server.listen(8812, '127.0.0.1', r));
// Clean up harness pages left over from earlier failed test runs.
for (const t of await (await fetch(`${CDP}/json/list`)).json()) {
  if (t.type === 'page' && t.url === 'http://127.0.0.1:8812/') {
    await fetch(`${CDP}/json/close/${t.id}`).catch(() => {});
  }
}
await sleep(400);

async function newTarget() {
  const info = await (await fetch(`${CDP}/json/new?about:blank`, { method: 'PUT' })).json();
  return info;
}
async function pages() {
  return (await (await fetch(`${CDP}/json/list`)).json()).filter(t => t.type === 'page');
}
async function findIframeTarget(excludeId) {
  for (let i = 0; i < 80; i++) {
    const all = await (await fetch(`${CDP}/json/list`)).json();
    const t = all.find(x => x.type === 'iframe' && /\/book(\?|$)/.test(x.url) && x.id !== excludeId);
    if (t) return t;
    await sleep(120);
  }
  throw new Error('iframe target not found');
}
function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    const contexts = [];
    const errors = [];
    let seq = 0;
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id); pending.delete(m.id);
        if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result);
      } else if (m.method === 'Runtime.executionContextCreated') {
        contexts.push(m.params.context);
      } else if (m.method === 'Runtime.exceptionThrown') {
        errors.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description || ''));
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        errors.push(m.params.args.map(a => a.value || a.description).join(' '));
      } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
        errors.push(m.params.entry.text);
      }
    };
    ws.onopen = () => resolve({
      contexts, errors,
      send(method, params = {}) {
        return new Promise((res, rej) => {
          const id = ++seq; pending.set(id, { res, rej });
          ws.send(JSON.stringify({ id, method, params }));
        });
      },
      close() { try { ws.close(); } catch (e) {} },
    });
    ws.onerror = () => reject(new Error('websocket error'));
  });
}
async function ev(c, ctxId, expr) {
  const r = await c.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, contextId: ctxId });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''));
  return r.result.value;
}
async function findBookContext(c, wantEmbedded, timeout = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    for (const ctx of [...c.contexts].reverse()) {
      if (ctx.auxData && ctx.auxData.isDefault === false) continue;
      try {
        const ok = await ev(c, ctx.id, `(() => { const tabs = document.querySelectorAll('.tab').length; if (!tabs) return null; let embedded = true; try { embedded = window.self !== window.top; } catch (e) { embedded = true; } return { embedded, title: document.title, tabs }; })()`);
        if (ok && ok.embedded === wantEmbedded) return ctx.id;
      } catch (e) { /* context may be gone */ }
    }
    await sleep(120);
  }
  throw new Error('book context not found, embedded=' + wantEmbedded);
}
async function realClick(inputC, c, ctxId, sel, iframeOffset = { x: 0, y: 0 }) {
  await ev(c, ctxId, `(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (el) el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); return !!el; })()`);
  await sleep(220);
  const rect = await ev(c, ctxId, `(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, hit: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.className }; })()`);
  if (!rect) throw new Error('selector not found: ' + sel);
  log('click target', sel, rect);
  const x = rect.x + iframeOffset.x, y = rect.y + iframeOffset.y;
  await inputC.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await inputC.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await sleep(550);
  return rect;
}
function log(label, val, ...rest) { console.log(label, JSON.stringify(val), ...rest.map(x => JSON.stringify(x))); }

async function testEmbedded() {
  const info = await newTarget();
  const pc = await connect(info.webSocketDebuggerUrl);
  await pc.send('Page.enable'); await pc.send('Runtime.enable');
  await pc.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
  await pc.send('Page.navigate', { url: 'http://127.0.0.1:8812/' });
  const frameInfo1 = await findIframeTarget();
  const c = await connect(frameInfo1.webSocketDebuggerUrl);
  await c.send('Runtime.enable'); await c.send('Log.enable');
  const ctx = await findBookContext(c, true);
  await sleep(500);
  const beforeTargets = (await pages()).length;
  log('embedded initial', await ev(c, ctx, `({ embedded: document.body.classList.contains('is-embed'), bannerHidden: document.getElementById('embedBanner').hidden, bannerText: document.querySelector('#embedBanner [data-embed-text]').textContent, hint: document.querySelector('.save-hint')?.textContent, storageUsable: (() => { try { localStorage.setItem('__probe','1'); localStorage.removeItem('__probe'); return true; } catch (e) { return false; } })(), tabs: [...document.querySelectorAll('.tab')].map(b => b.innerText.replace(/\\n/g,' ')) })`));

  await ev(c, ctx, `document.querySelector('[data-tab="library"]').click()`);
  await sleep(500);
  log('library', await ev(c, ctx, `({ hasResLinks: document.querySelectorAll('.res-open').length, firstTitle: document.querySelector('.res-open')?.getAttribute('data-res-title'), firstHref: document.querySelector('.res-open')?.href })`));
  await realClick(pc, c, ctx, '.res-open');
  await sleep(700);
  log('after resource click (embedded)', await ev(c, ctx, `({ modalHidden: document.getElementById('linkModal').hidden, modalTitle: document.getElementById('lmTitle').textContent, modalUrl: document.getElementById('lmUrl').value, copyLabel: document.getElementById('lmCopy').textContent, bodyLocked: document.body.classList.contains('modal-open'), activeTag: document.activeElement?.tagName, activeId: document.activeElement?.id })`));
  log('targets after click', { before: beforeTargets, after: (await pages()).length });
  // Escape closes and focus returns
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(250);
  log('after Escape', await ev(c, ctx, `({ modalHidden: document.getElementById('linkModal').hidden, bodyLocked: document.body.classList.contains('modal-open'), focusTag: document.activeElement?.tagName, focusClass: document.activeElement?.className })`));
  // Open via second resource in tree, then click the modal copy button and close it
  await ev(c, ctx, `document.querySelector('[data-tab="tree"]').click()`);
  await sleep(450);
  await ev(c, ctx, `document.querySelector('#skill-m1-1 details').open = true`);
  await sleep(200);
  await realClick(pc, c, ctx, '[data-skill="m1-1"][data-dim="0"]');
  await sleep(250);
  const lightCount = await ev(c, ctx, `(() => { const b = document.querySelector('[data-skill="m1-1"][data-dim="0"]'); return { on: document.querySelectorAll('#skill-m1-1 .light-btn.on').length, cls: b?.className, pressed: b?.getAttribute('aria-pressed'), tabActive: document.querySelector('.tab.active')?.getAttribute('data-tab'), stored: (() => { try { return localStorage.getItem('agent-skillbook-v1'); } catch (e) { return 'blocked'; } })() }; })()`);
  log('preview light toggle', lightCount);
  await realClick(pc, c, ctx, '.sd-res a');
  await sleep(650);
  log('tree resource click', await ev(c, ctx, `({ modalHidden: document.getElementById('linkModal').hidden, modalTitle: document.getElementById('lmTitle').textContent, modalUrl: document.getElementById('lmUrl').value, copyLabel: document.getElementById('lmCopy').textContent })`));
  await realClick(pc, c, ctx, '#lmCopy');
  await sleep(700);
  log('after modal copy click', await ev(c, ctx, `({ copyLabel: document.getElementById('lmCopy').textContent, toast: document.getElementById('toast').textContent, toastShown: document.getElementById('toast').classList.contains('show') })`));
  await realClick(pc, c, ctx, '#lmClose');
  await sleep(250);
  log('after close button', await ev(c, ctx, `({ modalHidden: document.getElementById('linkModal').hidden, bodyLocked: document.body.classList.contains('modal-open'), focusClass: document.activeElement?.className })`));

  // Reload in preview, confirm the light toggled above was not persisted
  const oldFrameId = frameInfo1.id;
  await pc.send('Page.reload', {});
  await sleep(700);
  const frameInfo2 = await findIframeTarget(oldFrameId);
  let c2;
  for (let i = 0; i < 20; i++) {
    try { c2 = await connect(frameInfo2.webSocketDebuggerUrl); break; }
    catch (e) { await sleep(200); }
  }
  if (!c2) throw new Error('could not connect to reloaded iframe');
  await c2.send('Runtime.enable'); await c2.send('Log.enable');
  const ctx2 = await findBookContext(c2, true);
  await sleep(500);
  await ev(c2, ctx2, `document.querySelector('[data-tab="tree"]').click()`);
  await sleep(450);
  log('preview persistence', await ev(c2, ctx2, `({ toggledBeforeReload: ${lightCount.on}, onAfterReload: document.querySelectorAll('#skill-m1-1 .light-btn.on').length, hint: document.querySelector('.save-hint')?.textContent, activeTab: document.querySelector('.tab.active')?.getAttribute('data-tab') })`));
  log('errors embedded', c.errors);
  c2.close();
  c.close();
  pc.close();
  try { await fetch(`${CDP}/json/close/${info.id}`); } catch (e) {}
}

async function testStandalone() {
  const info = await newTarget();
  const c = await connect(info.webSocketDebuggerUrl);
  await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Log.enable');
  await c.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
  await c.send('Page.navigate', { url: standaloneUrl });
  const ctx = await findBookContext(c, false);
  await sleep(400);
  log('standalone initial', await ev(c, ctx, `({ embedded: document.body.classList.contains('is-embed'), bannerHidden: document.getElementById('embedBanner').hidden, hint: document.querySelector('.save-hint')?.textContent, storageUsable: (() => { try { localStorage.setItem('__probe','1'); localStorage.removeItem('__probe'); return true; } catch (e) { return false; } })() })`));
  await ev(c, ctx, `document.querySelector('[data-tab="library"]').click()`);
  await sleep(450);
  const targetsBefore = (await pages()).map(t => t.id);
  await realClick(c, c, ctx, '.res-open');
  await sleep(900);
  const targetsAfter = await pages();
  log('standalone click', { openedNewTarget: targetsAfter.length > targetsBefore.length, newUrl: targetsAfter.filter(t => !targetsBefore.includes(t.id)).map(t => t.url), modalExists: await ev(c, ctx, `!!document.getElementById('linkModal') && !document.getElementById('linkModal').hidden`) });
  log('errors standalone', c.errors);
  c.close();
  try { await fetch(`${CDP}/json/close/${info.id}`); } catch (e) {}
}

await testEmbedded();
await testStandalone();
server.close();
