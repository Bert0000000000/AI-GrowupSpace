import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { data } from './data.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const outDir = root;
const outFile = path.join(outDir, 'Agent技能书.html');

const css = fs.readFileSync(path.join(here, 'styles.css'), 'utf8');
const js = fs.readFileSync(path.join(here, 'app.js'), 'utf8');
const dataJSON = JSON.stringify(data).replace(/</g, '\\u003c');

const head = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <meta name="description" content="Agent 技能书：56 个技能的交互式学习地图。概念、实操、作品、传授四维点亮，点亮进度、实战任务与产出记录全部自动保存到本地知识库；8 大领域、5 个阶段、4 个实战项目与 94 个已核验学习资源。">
  <title>Agent 技能书 · 把 Agent 学成一套可交付的能力</title>
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%231c2733'/%3E%3Ctext x='32' y='43' text-anchor='middle' font-family='Georgia,serif' font-size='30' font-weight='700' fill='%23f7f1e4'%3EA%3C/text%3E%3C/svg%3E">
  <style>
${css}
  </style>
</head>
<body>
  <header class="site-head">
    <div class="wrap">
      <div class="topbar">
        <div class="brand">
          <div class="brand-mark" aria-hidden="true">AB</div>
          <div>
            <div class="brand-name">Agent 技能书</div>
            <div class="brand-sub">Personal Learning Atlas · 2027</div>
          </div>
        </div>
        <div class="top-actions">
          <span class="save-hint">正在连接知识库…</span>
          <button type="button" class="btn" data-action="export-json" title="把当前点亮进度导出为 JSON 备份">导出<span class="btn-long">进度</span></button>
          <button type="button" class="btn" data-action="import" title="从 JSON 备份恢复进度">导入</button>
          <button type="button" class="btn primary" data-action="export-md" title="导出带技能明细与项目任务的 Markdown 报告">导出<span class="btn-long">学习</span>报告</button>
        </div>
      </div>
      <nav class="tabs" aria-label="主导航">
        <button type="button" class="tab" data-tab="overview"><span class="tab-num">01</span>总览</button>
        <button type="button" class="tab" data-tab="map"><span class="tab-num">02</span>全景地图</button>
        <button type="button" class="tab" data-tab="tree"><span class="tab-num">03</span>技能树 <span class="tab-count" id="tabCountTree">0/224</span></button>
        <button type="button" class="tab" data-tab="path"><span class="tab-num">04</span>学习路线</button>
        <button type="button" class="tab" data-tab="lab"><span class="tab-num">05</span>实战工坊</button>
        <button type="button" class="tab" data-tab="library"><span class="tab-num">06</span>资源库</button>
        <button type="button" class="tab" data-tab="outputs"><span class="tab-num">07</span>产出记录 <span class="tab-count" id="tabCountOutputs">0</span></button>
      </nav>
    </div>
  </header>

  <main>
    <div class="wrap">
      <div class="embed-banner" id="embedBanner" hidden>
        <span class="embed-ico" aria-hidden="true">◈</span>
        <span data-embed-text>内置预览模式：外部链接无法直接跳转新窗口，点击资源会复制链接；正在连接知识库，点亮、实战任务与产出记录会自动保存到知识库。</span>
      </div>
      <div id="viewRoot"></div>
    </div>
  </main>

  <footer class="site-footer">
    <div class="wrap footer-inner">
      <div><b>Agent 技能书</b> · v${data.meta.version} · 数据源核验 ${data.meta.verifiedAt}<br>${data.meta.totalSkills} 个技能节点 · ${data.meta.totalLights} 盏灯 · ${data.meta.totalResources} 个已核验资源 · 进度与产出记录可同步到本地知识库</div>
      <div class="footer-links">
        <button type="button" class="linklike" data-tab="map">全景地图</button>
        <button type="button" class="linklike" data-tab="tree">技能树</button>
        <button type="button" class="linklike" data-tab="path">学习路线</button>
        <button type="button" class="linklike" data-tab="library">资源库</button>
        <button type="button" class="linklike" data-tab="outputs">产出记录</button>
        <button type="button" class="linklike" data-action="reset">重置进度</button>
      </div>
    </div>
  </footer>

  <input type="file" id="importFile" accept="application/json,.json" hidden>
  <div id="toast" class="toast" role="status" aria-live="polite"></div>
  <div id="linkModal" class="link-modal" hidden>
    <div class="lm-backdrop" data-link-close></div>
    <div class="lm-card" role="dialog" aria-modal="true" aria-labelledby="lmTitle">
      <div class="lm-kicker">外部学习资源</div>
      <h3 id="lmTitle"></h3>
      <p class="lm-desc">内置预览拦住了新窗口跳转。链接会自动复制到剪贴板，去浏览器地址栏粘贴打开即可；或者用系统浏览器打开本文件，以后资源就能直接点击跳转。</p>
      <input id="lmUrl" class="lm-url" type="text" readonly aria-label="资源链接">
      <div class="lm-actions">
        <button type="button" class="btn primary" id="lmCopy">复制链接</button>
        <button type="button" class="btn" id="lmClose" data-link-close>关闭</button>
      </div>
    </div>
  </div>
  <noscript><div style="padding:24px;text-align:center">本页面需要启用 JavaScript 才能显示交互式技能地图与进度记录。</div></noscript>

  <script>
window.__DATA__ = ${dataJSON};
  </script>
  <script>
${js}
  </script>
</body>
</html>
`;

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outFile, head, 'utf8');
console.log(JSON.stringify({ outFile, bytes: Buffer.byteLength(head, 'utf8'), skills: data.skills.length, resources: data.resources.length }, null, 2));
