import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const pageUrl = pathToFileURL(path.join(root, 'Agent技能书.html')).href;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const health = await fetch('http://127.0.0.1:8799/api/health').then(r => r.ok).catch(() => false);
  if (health) throw new Error('安全保护：端口 8799 有知识库服务在运行；请先停止服务再运行链接与嵌入预览测试。');
  let info;
  for (let i = 0; i < 20; i++) {
    try {
      const res = await fetch('http://127.0.0.1:9333/json/new?about:blank', { method: 'PUT' });
      if (res.ok) { info = await res.json(); break; }
    } catch (e) { /* wait */ }
    await sleep(250);
  }
  if (!info) throw new Error('no devtools');
  const ws = new WebSocket(info.webSocketDebuggerUrl);
  const pending = new Map(); let seq = 0;
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws error')); });
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } };
  const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || '')); return r.result.value; };
  const clickAt = async (x, y) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: pageUrl + '#library' });
  for (let i = 0; i < 60; i++) { await sleep(150); const r = await send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true }).catch(() => null); if (r?.result?.value === 'complete') break; }
  await sleep(800);
  console.log('hash', await ev('location.hash'), 'tab', await ev(`document.querySelector('.tab.active')?.dataset.tab`), 'res', await ev(`document.querySelectorAll('.res-open').length`));
  // first resource link in library
  const link = await ev(`(()=>{const el=document.querySelector('.res-open'); if(!el) return null; el.scrollIntoView({block:'center'}); const r=el.getBoundingClientRect(); return {href:el.href,target:el.target,rel:el.rel,x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height,text:el.innerText};})()`);
  await sleep(400);
  const pos = await ev(`(()=>{const el=document.querySelector('.res-open'); const r=el.getBoundingClientRect(); const at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2); return {x:r.left+r.width/2,y:r.top+r.height/2,topEl:at?.tagName+'.'+at?.className, topHref:at?.closest('a')?.href};})()`);
  console.log('link', JSON.stringify(link));
  console.log('hit', JSON.stringify(pos));
  if (link && pos) await clickAt(pos.x, pos.y);
  await sleep(1500);
  const list = await (await fetch('http://127.0.0.1:9333/json/list')).json();
  console.log('targets', JSON.stringify(list.map(t => ({ type: t.type, url: t.url, title: t.title })), null, 2));

  // skill card resource link: go tree, filter to m1-1 via leaf jump, open details, click first resource anchor
  await send('Page.navigate', { url: pageUrl + '#tree' });
  await sleep(900);
  await ev(`document.querySelector('[data-skill-jump="m1-1"]').click()`);
  await sleep(600);
  await ev(`document.querySelector('#skill-m1-1 details.skill-detail').open = true`);
  await sleep(200);
  const link2 = await ev(`(()=>{const el=document.querySelector('#skill-m1-1 .sd-res a'); if(!el) return null; el.scrollIntoView({block:'center'}); const r=el.getBoundingClientRect(); return {href:el.href,target:el.target,rel:el.rel,x:r.left+r.width/2,y:r.top+r.height/2,text:el.innerText};})()`);
  await sleep(300);
  const pos2 = await ev(`(()=>{const el=document.querySelector('#skill-m1-1 .sd-res a'); const r=el.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
  console.log('card link', JSON.stringify(link2));
  if (link2 && pos2) await clickAt(pos2.x, pos2.y);
  await sleep(1500);
  const list2 = await (await fetch('http://127.0.0.1:9333/json/list')).json();
  console.log('targets2', JSON.stringify(list2.map(t => ({ type: t.type, url: t.url, title: t.title })), null, 2));
  ws.close();
}
main().catch(e => { console.error('FAILED', e); process.exit(1); });
