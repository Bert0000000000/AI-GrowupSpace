import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const pageUrl = pathToFileURL(path.join(root, 'Agent技能书.html')).href;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function newPage() {
  for (let i = 0; i < 20; i++) {
    try {
      const res = await fetch('http://127.0.0.1:9333/json/new?about:blank', { method: 'PUT' });
      if (res.ok) return await res.json();
    } catch (e) { /* wait for chrome */ }
    await sleep(250);
  }
  throw new Error('Chrome DevTools endpoint not reachable on 9333');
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

async function main() {
  const health = await fetch('http://127.0.0.1:8799/api/health').then(r => r.ok).catch(() => false);
  if (health) throw new Error('安全保护：端口 8799 有知识库服务在运行；本测试会操作进度并可能触发自动保存，请先停止服务再运行。');
  const info = await newPage();
  const c = await connect(info.webSocketDebuggerUrl);
  await c.send('Page.enable');
  await c.send('Runtime.enable');
  await c.send('Log.enable');
  const ev = async expr => {
    const r = await c.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''));
    return r.result.value;
  };
  const log = (label, val) => console.log(label, JSON.stringify(val));
  const size = async (width, height, mobile) => {
    await c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await sleep(200);
  };
  const navigate = async () => {
    await c.send('Page.navigate', { url: pageUrl + '#overview' });
    for (let i = 0; i < 60; i++) {
      await sleep(150);
      const r = await c.send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true }).catch(() => null);
      if (r && r.result && r.result.value === 'complete') break;
    }
    await sleep(450);
  };
  async function shotEl(name, selector) {
    const r = await ev(`(()=>{const el=document.querySelector(${JSON.stringify(selector)}); if(!el) return null; const r=el.getBoundingClientRect(); return {x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height};})()`);
    if (!r) throw new Error('element not found for shot: ' + selector);
    const res = await c.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, fromSurface: true, clip: { x: r.x, y: r.y, width: r.width, height: r.height, scale: 1 } });
    const file = path.join(here, name);
    fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
    console.log('shot', name, fs.statSync(file).size, r);
  }

  // ---------- desktop 1440 ----------
  await size(1440, 1100, false);
  await navigate();
  await ev('localStorage.clear()');
  await c.send('Page.reload', {});
  await sleep(700);
  log('overview tree', await ev(`(()=>{
    const t=document.querySelector('#view-overview [data-cap-tree]');
    const sc=t?.querySelector('.ct-scroll');
    const root=t?.querySelector('.ct-root')?.getBoundingClientRect();
    const sr=sc?.getBoundingClientRect();
    const leaves=[...t.querySelectorAll('.ct-leaf')];
    return {
      treeExists:!!t, roots:t?.querySelectorAll('.ct-root').length, domains:t?.querySelectorAll('.ct-domain').length, leaves:leaves.length,
      dotGroups:leaves.filter(l=>l.querySelectorAll('.ct-dots i').length===4).length,
      rootText:t?.querySelector('.ct-root-title')?.innerText, rootMeta:t?.querySelector('[data-cap-root-meta]')?.innerText,
      rootCentered: root && sr ? Math.round(root.left + root.width/2 - (sr.left + sr.width/2)) : null,
      scroll: sc ? {sw:sc.scrollWidth,cw:sc.clientWidth,sl:sc.scrollLeft} : null,
      docW:document.documentElement.scrollWidth, innerW:window.innerWidth, treeHeight:Math.round(t.getBoundingClientRect().height),
      treePosY:Math.round(t.getBoundingClientRect().top + scrollY),
      domainTitles:[...t.querySelectorAll('.ct-dom-title')].map(x=>x.innerText),
      firstLeaf:t?.querySelector('.ct-leaf')?.innerText.replace(/\\n/g,' / ')
    };
  })()`));
  await shotEl('shot-tree-desktop.png', '#view-overview [data-cap-tree]');

  // click a leaf in the overview tree -> jumps to tree tab, filtered to its domain, highlights card
  await ev(`document.querySelector('#view-overview .ct-leaf[data-skill-jump="m2-3"]').click()`);
  await sleep(700);
  log('leaf jump', await ev(`({tab:document.querySelector('.tab.active')?.dataset.tab, hash:location.hash, cards:document.querySelectorAll('.skill-card').length, targetExists:!!document.getElementById('skill-m2-3'), targetInView:(()=>{const r=document.getElementById('skill-m2-3')?.getBoundingClientRect(); return r?{top:Math.round(r.top),bottom:Math.round(r.bottom),vh:innerHeight}:null})(), activeDomain:document.querySelector('[data-filter-domain].active')?.dataset.filterDomain, treeTabDomains:document.querySelectorAll('#view-tree .ct-domain').length, treeTabLeaves:document.querySelectorAll('#view-tree .ct-leaf').length})`));
  await ev('scrollTo(0,0)');
  await sleep(250);
  await shotEl('shot-tree-tab.png', '#view-tree > .cap-tree');

  // toggle all four lights on m2-3 (visible due to domain filter) and check tree diagram syncs
  await ev(`document.querySelector('[data-domain-jump="m2"]')`)
  for (let i = 0; i < 4; i++) await ev(`document.querySelector('[data-skill="m2-3"][data-dim="${i}"]').click()`);
  await sleep(250);
  log('after lights', await ev(`(()=>{
    const leaf=document.querySelector('#view-tree [data-cap-leaf="m2-3"]');
    return {
      cardMastered:document.getElementById('skill-m2-3').classList.contains('mastered'),
      leafMastered:leaf?.classList.contains('mastered'), leafOn:leaf?.querySelectorAll('.ct-dots i.on').length,
      rootMeta:document.querySelector('#view-tree [data-cap-root-meta]')?.innerText,
      domCount:document.querySelector('#view-tree [data-cap-domain-count="m2"]')?.innerText,
      lit:document.getElementById('treeLitCount')?.innerText, mastered:document.getElementById('treeMasteredCount')?.innerText,
      scroll: (()=>{const sc=document.querySelector('#view-tree .ct-scroll'); return {sw:sc.scrollWidth,cw:sc.clientWidth,sl:sc.scrollLeft}})()
    };
  })()`));
  log('desktop events', c.events);

  // ---------- mobile 390 ----------
  await size(390, 844, true);
  await navigate();
  await ev('scrollTo(0,0)');
  await sleep(500);
  log('mobile', await ev(`(()=>{
    const doc=document.documentElement;
    const sc=document.querySelector('#view-overview .ct-scroll');
    const t=document.querySelector('#view-overview [data-cap-tree]');
    const root=t.querySelector('.ct-root').getBoundingClientRect();
    const sr=sc.getBoundingClientRect();
    return {
      docW:doc.scrollWidth, innerW:window.innerWidth, bodyW:document.body.scrollWidth,
      treeW:Math.round(t.getBoundingClientRect().width), rootCenterOffset:Math.round(root.left + root.width/2 - (sr.left + sr.width/2)),
      scroll:{sw:sc.scrollWidth,cw:sc.clientWidth,sl:Math.round(sc.scrollLeft)},
      rootVisible: root.left >= sr.left - 1 && root.right <= sr.right + 1,
      hintVisible: getComputedStyle(t.querySelector('.ct-hint')).display !== 'none',
      arrows:t.querySelectorAll('.ct-leaf').length
    };
  })()`));
  await ev(`document.querySelector('#view-overview .ct-scroll').scrollIntoView({block:'center'})`);
  await sleep(300);
  await shotEl('shot-tree-mobile.png', '#view-overview [data-cap-tree]');

  // tree tab on mobile should not overflow page
  await ev(`document.querySelector('.tab[data-tab="tree"]').click()`);
  await sleep(500);
  log('mobile tree tab', await ev(`(()=>{
    const doc=document.documentElement; const sc=document.querySelector('#view-tree .ct-scroll');
    return {docW:doc.scrollWidth,innerW:innerWidth,scroll:{sw:sc.scrollWidth,cw:sc.clientWidth,sl:Math.round(sc.scrollLeft)}, cards:document.querySelectorAll('.skill-card').length};
  })()`));
  await ev(`document.querySelector('.tab[data-tab="overview"]').click()`);
  await sleep(400);
  log('mobile events', c.events);

  c.close();
}
main().catch(err => { console.error('FAILED', err); process.exit(1); });
