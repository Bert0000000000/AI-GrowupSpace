(function () {
  'use strict';

  const D = window.__DATA__;
  const { domains, skills, dims, kinds, phases, projects, resources, meta } = D;
  const byId = Object.fromEntries(skills.map(s => [s.id, s]));
  const resById = Object.fromEntries(resources.map(r => [r.id, r]));
  const domainById = Object.fromEntries(domains.map(d => [d.id, d]));
  const projectById = Object.fromEntries(projects.map(p => [p.id, p]));
  const phaseById = Object.fromEntries(phases.map(p => [p.id, p]));
  const STORAGE_KEY = 'agent-skillbook-v1';
  const TABS = ['overview', 'map', 'tree', 'path', 'lab', 'library', 'outputs'];
  const OUTPUT_TYPES = ['分享', '视频', '文章', '项目', '其他'];
  const OUTPUT_CLASS = { '分享': 'share', '视频': 'video', '文章': 'article', '项目': 'project', '其他': 'other' };
  const KB_API = (() => {
    try {
      const q = new URLSearchParams(location.search).get('kb');
      if (q && /^https?:\/\//i.test(q)) return q.replace(/\/+$/, '') + '/api/records';
    } catch (e) { /* ignore */ }
    if (location.protocol === 'http:' && location.port === '8799') return '/api/records';
    return 'http://127.0.0.1:8799/api/records';
  })();
  let kbOnline = false;
  let kbBusy = false, kbDirty = false, kbRetryTimer = null, kbRetryDelay = 3000, kbEpoch = '', kbForceServer = false;
  const STATE_NAMES = { all: '全部', todo: '未开始', doing: '进行中', done: '已掌握' };
  const PLATFORM_NAMES = { all: '全部', bilibili: 'B 站课程', github: 'GitHub 开源', doc: '文档 / 论文' };
  const openDetails = new Set();
  const EMBEDDED = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
  let storageOK = false;
  try { localStorage.setItem('__agentbook_probe__', '1'); localStorage.removeItem('__agentbook_probe__'); storageOK = true; } catch (e) { storageOK = false; }

  skills.forEach(s => {
    s._text = [s.title, s.summary, s.key, s.tags.join(' '), s.steps.join(' '), s.id].join(' ').toLowerCase();
  });
  const resourceUsage = {};
  skills.forEach(s => s.resources.forEach(id => { resourceUsage[id] = (resourceUsage[id] || 0) + 1; }));
  projects.forEach(p => p.resources.forEach(id => { resourceUsage[id] = (resourceUsage[id] || 0) + 1; }));

  const state = {
    tab: 'overview',
    lights: {},
    projectTasks: {},
    outputs: [],
    filters: { domain: 'all', kind: 'all', status: 'all', q: '' },
    lib: { platform: 'all', q: '' },
    outputsFilter: { type: 'all', q: '' },
    outputSkillDraft: '',
    updatedAt: '',
  };

  // ---------- helpers ----------
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function popcount(n) {
    let c = 0;
    n = n | 0;
    while (n) { c += n & 1; n >>= 1; }
    return c;
  }
  function lightsOf(id) { return state.lights[id] | 0; }
  function bitOn(id, i) { return ((lightsOf(id) >> i) & 1) === 1; }
  function isMastered(id) { return lightsOf(id) === 15; }
  function domainStats(id) {
    const list = skills.filter(s => s.domain === id);
    let lit = 0, mastered = 0;
    list.forEach(s => { lit += popcount(lightsOf(s.id)); if (isMastered(s.id)) mastered += 1; });
    return { count: list.length, max: list.length * 4, lit, mastered };
  }
  function phaseStats(p) {
    let lit = 0, mastered = 0;
    p.skills.forEach(id => { lit += popcount(lightsOf(id)); if (isMastered(id)) mastered += 1; });
    return { lit, max: p.skills.length * 4, mastered, count: p.skills.length };
  }
  function projectStats(p) {
    const arr = state.projectTasks[p.id] || [];
    const done = arr.filter(Boolean).length;
    return { done, total: p.tasks.length };
  }
  function globalStats() {
    let lit = 0, mastered = 0;
    skills.forEach(s => { lit += popcount(lightsOf(s.id)); if (isMastered(s.id)) mastered += 1; });
    let pDone = 0, pTotal = 0;
    projects.forEach(p => { const st = projectStats(p); pDone += st.done; pTotal += st.total; });
    return { lit, max: skills.length * 4, mastered, skills: skills.length, pDone, pTotal };
  }
  function normalizeTasks(obj) {
    const out = {};
    projects.forEach(p => {
      const arr = obj && Array.isArray(obj[p.id]) ? obj[p.id] : [];
      out[p.id] = p.tasks.map((_, i) => Boolean(arr[i]));
    });
    return out;
  }
  function todayStr() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function normalizeUrl(raw) {
    let u = String(raw || '').trim();
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return null;
      u = 'https://' + u;
    }
    try {
      const x = new URL(u);
      if (x.protocol !== 'http:' && x.protocol !== 'https:') return null;
      return x.href;
    } catch (e) { return null; }
  }
  function normalizeOutputs(arr) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    arr.forEach((o, i) => {
      if (!o || typeof o !== 'object') return;
      const skillId = String(o.skillId || '');
      if (!byId[skillId]) return;
      const title = String(o.title || '').trim().slice(0, 140);
      if (!title) return;
      const type = OUTPUT_TYPES.includes(o.type) ? o.type : '其他';
      const rawUrl = String(o.url || '').trim().slice(0, 500);
      const url = rawUrl ? (normalizeUrl(rawUrl) || '') : '';
      const date = /^\d{4}-\d{2}-\d{2}$/.test(o.date || '') ? o.date : todayStr();
      const note = String(o.note || '').trim().slice(0, 300);
      const id = /^[a-zA-Z0-9_-]{4,40}$/.test(o.id || '') ? o.id : `out-${Date.now().toString(36)}-${i}-${Math.random().toString(36).slice(2, 6)}`;
      out.push({ id, skillId, type, title, url, date, note, createdAt: o.createdAt || new Date().toISOString() });
    });
    return out;
  }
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
  function applyState(data) {
    state.lights = normalizeLights(data && data.lights);
    state.projectTasks = normalizeTasks(data && data.projectTasks);
    state.outputs = normalizeOutputs(data && data.outputs);
    state.updatedAt = data && typeof data.updatedAt === 'string' ? data.updatedAt : '';
    if (data && typeof data.epoch === 'string') kbEpoch = data.epoch;
  }
  function load() {
    if (!storageOK) return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      applyState(JSON.parse(raw));
    } catch (e) { /* ignore corrupted local state; export can still work */ }
  }
  function persistLocal() {
    if (!storageOK) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: 2, epoch: kbEpoch, lights: state.lights, projectTasks: state.projectTasks, outputs: state.outputs, updatedAt: state.updatedAt,
      }));
    } catch (e) {
      storageOK = false;
    }
  }
  function save() {
    state.updatedAt = new Date().toISOString();
    persistLocal();
    kbDirty = true;
    if (!kbBusy) flushKB();
    updateRuntimeNotices();
  }
  function hasLocalProgress() {
    return Object.keys(state.lights).length > 0 || state.outputs.length > 0 || Object.values(state.projectTasks).some(arr => arr && arr.some(Boolean));
  }
  function hasProgress(s) {
    return !!s && ((s.lights && Object.keys(s.lights).length > 0) || (Array.isArray(s.outputs) && s.outputs.length > 0) || Object.values(s.projectTasks || {}).some(arr => Array.isArray(arr) && arr.some(Boolean)));
  }
  function kbPayload() {
    return { epoch: kbEpoch, lights: state.lights, projectTasks: state.projectTasks, outputs: state.outputs, updatedAt: state.updatedAt || new Date().toISOString() };
  }
  function scheduleKBRetry() {
    if (kbRetryTimer) return;
    kbRetryTimer = setTimeout(() => {
      kbRetryTimer = null;
      kbRetryDelay = Math.min(15000, kbRetryDelay + 3000);
      if (!kbOnline && !kbBusy) initKB();
    }, kbRetryDelay);
  }
  async function flushKB() {
    if (kbBusy) return;
    kbBusy = true;
    try {
      while (kbDirty) {
        kbDirty = false;
        const r = await fetch(KB_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(kbPayload()) });
        if (!r.ok) {
          if (r.status === 409) {
            const j = await r.json().catch(() => null);
            if (j && j.state) {
              kbEpoch = typeof j.state.epoch === 'string' ? j.state.epoch : '';
              const err = new Error('epoch changed'); err.code = 'epoch'; throw err;
            }
          }
          throw new Error('kb ' + r.status);
        }
        const wasOffline = !kbOnline;
        kbOnline = true;
        kbRetryDelay = 3000;
        if (kbRetryTimer) { clearTimeout(kbRetryTimer); kbRetryTimer = null; }
        updateRuntimeNotices();
        if (wasOffline) toast('已连接知识库，记录已全部自动保存');
      }
    } catch (e) {
      kbOnline = false;
      if (e && e.code === 'epoch') {
        // 服务端数据被重置或换了一代：丢弃旧请求，下一次 initKB 以服务端较新的状态为准。
        kbDirty = false;
        kbForceServer = true;
        if (kbRetryTimer) { clearTimeout(kbRetryTimer); kbRetryTimer = null; }
        setTimeout(() => { if (!kbBusy) initKB(); }, 0);
      } else {
        kbDirty = true;
        scheduleKBRetry();
      }
      updateRuntimeNotices();
    } finally {
      kbBusy = false;
      if (kbDirty && kbOnline) flushKB();
    }
  }
  function initKB() {
    fetch(KB_API, { cache: 'no-store' })
      .then(r => { if (!r.ok) throw new Error('kb ' + r.status); return r.json(); })
      .then(j => {
        if (!j || !j.state) throw new Error('bad kb response');
        kbOnline = true;
        kbRetryDelay = 3000;
        kbEpoch = typeof j.state.epoch === 'string' ? j.state.epoch : '';
        if (kbRetryTimer) { clearTimeout(kbRetryTimer); kbRetryTimer = null; }
        const localTime = state.updatedAt ? Date.parse(state.updatedAt) : 0;
        const serverTime = j.state.updatedAt ? Date.parse(j.state.updatedAt) : 0;
        if (kbForceServer) {
          // 本页原先连接的是旧 epoch（服务端已重置）。此时以服务端为准，绝不把旧页面的整包进度写回。
          kbForceServer = false;
          kbDirty = false;
          applyState(j.state);
          persistLocal();
          updateRuntimeNotices();
          renderCurrent();
          return;
        }
        // 服务端有进度时按时间新者胜；服务端为空（例如刚被重置）时，只有本地保存时间不早于服务端
        // 才允许把本地进度补写回去，避免旧页面把重置前的过期状态重新写回知识库。
        const preferLocal = hasLocalProgress() && (hasProgress(j.state) ? localTime > serverTime : (serverTime === 0 || localTime >= serverTime));
        if (preferLocal) {
          kbDirty = true;
          updateRuntimeNotices();
          if (!kbBusy) flushKB();
          return;
        }
        if (kbDirty) {
          updateRuntimeNotices();
          if (!kbBusy) flushKB();
          return;
        }
        applyState(j.state);
        persistLocal();
        updateRuntimeNotices();
        renderCurrent();
      })
      .catch(() => { kbOnline = false; scheduleKBRetry(); updateRuntimeNotices(); });
  }
  function updateRuntimeNotices() {
    document.body.classList.toggle('is-embed', EMBEDDED);
    const banner = document.getElementById('embedBanner');
    if (banner) {
      banner.hidden = !EMBEDDED;
      const txt = banner.querySelector('[data-embed-text]');
      if (txt) {
        if (kbOnline) txt.textContent = '内置预览模式：外部链接无法直接跳转新窗口，点击资源会复制链接；已连接知识库，所有学习记录会自动保存。';
        else if (storageOK) txt.textContent = '内置预览模式：外部链接无法直接跳转新窗口，点击资源会复制链接；知识库未连接，记录先暂存在本机浏览器，恢复连接后自动写入知识库。';
        else txt.textContent = '内置预览模式：外部链接无法直接跳转新窗口，点击资源会复制链接；知识库未连接，请启动「启动Agent技能书.cmd」，本页会自动重试同步。';
      }
    }
    const hint = document.querySelector('.save-hint');
    if (hint) {
      hint.textContent = kbOnline ? '已连接知识库 · 自动保存' : (kbDirty ? '知识库未连接 · 已暂存，恢复后自动写入' : '知识库未连接 · 记录会先暂存');
      hint.classList.toggle('kb-on', kbOnline);
    }
  }
  let lastLinkFocus = null;
  function copyToClipboard(text, input) {
    return new Promise(resolve => {
      const fallback = () => {
        try {
          const el = input || document.getElementById('lmUrl');
          if (!el) { resolve(false); return; }
          el.focus();
          el.select();
          if (el.setSelectionRange) el.setSelectionRange(0, el.value.length);
          resolve(!!document.execCommand('copy'));
        } catch (e) { resolve(false); }
      };
      if (!EMBEDDED && navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(() => resolve(true), fallback);
      } else {
        fallback();
      }
    });
  }
  function openLinkModal(anchor) {
    const modal = document.getElementById('linkModal');
    if (!modal) return;
    lastLinkFocus = document.activeElement;
    const url = anchor.href;
    const title = anchor.getAttribute('data-res-title') || anchor.textContent.replace(/^[▶◈▤\s]+/, '').trim();
    document.getElementById('lmTitle').textContent = title || '学习资源';
    const input = document.getElementById('lmUrl');
    input.value = url;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    input.focus();
    input.select();
    const copyBtn = document.getElementById('lmCopy');
    if (copyBtn) copyBtn.textContent = '复制链接';
    copyToClipboard(url, input).then(ok => {
      if (ok) {
        if (copyBtn) copyBtn.textContent = '已复制 ✓';
        toast('链接已复制，去浏览器粘贴打开');
      } else {
        if (copyBtn) copyBtn.textContent = '再试一次复制';
        toast('请按 Ctrl+C 复制链接');
      }
    });
  }
  function closeLinkModal() {
    const modal = document.getElementById('linkModal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    if (lastLinkFocus && typeof lastLinkFocus.focus === 'function') lastLinkFocus.focus();
  }
  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }
  function fmtNum(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function platformLabel(p) { return p === 'bilibili' ? '▶ B 站视频' : p === 'github' ? '◈ GitHub' : '▤ 文档 / 论文'; }
  function domainCardHTML(d) {
    const st = domainStats(d.id);
    const pct = st.max ? Math.round(st.lit / st.max * 100) : 0;
    return `<button type="button" class="domain-card dc-${d.id}" data-domain-jump="${d.id}" aria-label="查看 ${esc(d.title)} 技能">
      <div class="dc-top"><span class="dc-num">M${d.num}</span><span class="dc-tag">${esc(d.hours)}</span></div>
      <div class="dc-title">${esc(d.title)}</div>
      <div class="dc-sub">${esc(d.subtitle)}</div>
      <div class="dc-question">${esc(d.question)}</div>
      <div class="dc-foot">
        <div class="dc-progress"><i style="width:${pct}%"></i></div>
        <div class="dc-counts"><span><b>${st.lit}</b> / ${st.max} 灯</span><span class="${st.mastered ? 'dc-mastered' : ''}"><b>${st.mastered}</b> / ${st.count} 掌握</span></div>
      </div>
    </button>`;
  }
  function phaseMiniHTML(p) {
    const st = phaseStats(p);
    const pct = st.max ? Math.round(st.lit / st.max * 100) : 0;
    return `<button type="button" class="phase-mini" data-phase-jump="${p.id}">
      <span class="pm-week">${esc(p.weeks)} · ${p.hours}h</span>
      <span class="pm-title">${esc(p.title)}</span>
      <span class="pm-tag">${esc(p.tagline)}</span>
      <div class="dc-progress" style="margin:4px 0 0"><i style="width:${pct}%;background:var(--accent)"></i></div>
      <span class="pm-foot"><span><b>${st.lit}</b> / ${st.max} 灯</span><span>${esc(p.num)} →</span></span>
    </button>`;
  }
  function projectMiniHTML(p) {
    const st = projectStats(p);
    return `<button type="button" class="project-mini" data-project-jump="${p.id}">
      <span class="pj-num">PROJECT ${esc(p.num)}</span>
      <h3>${esc(p.title)}</h3>
      <p>${esc(p.tagline)}</p>
      <span class="pj-meta">${esc(p.stage)} · 任务 ${st.done}/${st.total}</span>
    </button>`;
  }
  function capTreeHTML() {
    const g = globalStats();
    const cols = domains.map(d => {
      const st = domainStats(d.id);
      const leaves = skills.filter(s => s.domain === d.id).map(s => {
        const l = lightsOf(s.id);
        const dots = dims.map((_, i) => `<i class="${(l >> i) & 1 ? 'on' : ''}"></i>`).join('');
        return `<button type="button" class="ct-leaf ${l === 15 ? 'mastered' : ''}" data-skill-jump="${s.id}" data-cap-leaf="${s.id}" title="${esc(s.title)} · ${l} / 4 灯 · 点击定位学习卡">
          <span class="ct-dots" aria-hidden="true">${dots}</span><span class="ct-leaf-title">${esc(s.title)}</span>
        </button>`;
      }).join('');
      return `<div class="ct-col dc-${d.id}">
        <button type="button" class="ct-domain" data-domain-jump="${d.id}" title="${esc(d.title)} · ${esc(d.subtitle)}">
          <span class="ct-dom-top"><span class="ct-dom-num">M${d.num}</span><span class="ct-dom-count" data-cap-domain-count="${d.id}">${st.lit}/${st.max}</span></span>
          <span class="ct-dom-title">${esc(d.short)}</span>
          <span class="ct-dom-sub">${esc(d.title)}</span>
        </button>
        <div class="ct-children">${leaves}</div>
      </div>`;
    }).join('');
    return `<div class="cap-tree" data-cap-tree>
      <div class="ct-scroll" tabindex="0" aria-label="Agent 能力树，可横向滚动">
        <div class="ct-canvas">
          <div class="ct-root-wrap">
            <div class="ct-root">
              <span class="ct-root-kicker">Root · Agent 能力树</span>
              <span class="ct-root-title">Agent 工程能力</span>
              <span class="ct-root-meta" data-cap-root-meta><b>${g.lit}</b> / ${g.max} 灯 · ${g.mastered} / ${g.skills} 掌握</span>
            </div>
          </div>
          <div class="ct-trunk" aria-hidden="true"></div>
          <div class="ct-cols">${cols}</div>
        </div>
      </div>
      <div class="ct-foot">
        <span><i class="ct-legend-dot"></i>四颗小灯 = 概念 · 实操 · 作品 · 传授</span>
        <span class="ct-hint">← 左右滑动查看完整能力树 →</span>
        <span>点击领域 / 叶片 → 定位技能卡</span>
      </div>
    </div>`;
  }

  // ---------- outputs ----------
  function outputsOf(skillId) {
    return state.outputs.filter(o => o.skillId === skillId)
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  }
  function allOutputsSorted() {
    return [...state.outputs].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  }
  function outputTypeClass(type) { return OUTPUT_CLASS[type] || 'other'; }
  function outputLinkHTML(o) {
    const title = esc(o.title);
    if (!o.url) return `<span>${title}</span>`;
    return `<a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer" data-res-title="${title}">${title}</a>`;
  }
  function outputsOfSkillHTML(s) {
    const outs = outputsOf(s.id);
    return outs.map(o => `<div class="sd-output-item"><span class="out-type ${outputTypeClass(o.type)}">${esc(o.type)}</span>${outputLinkHTML(o)}<span class="sd-output-date">${esc(o.date)}</span></div>`).join('');
  }
  function filteredOutputs() {
    const f = state.outputsFilter;
    const q = f.q.trim().toLowerCase();
    return allOutputsSorted().filter(o => {
      if (f.type !== 'all' && o.type !== f.type) return false;
      if (!q) return true;
      const s = byId[o.skillId];
      const d = s ? domainById[s.domain] : null;
      return [o.title, o.note, o.type, o.date, s ? s.title : '', d ? d.title : ''].join(' ').toLowerCase().includes(q);
    });
  }
  function outputCardHTML(o) {
    const s = byId[o.skillId];
    const d = domainById[s.domain];
    const cls = outputTypeClass(o.type);
    const title = esc(o.title);
    const href = o.url ? `<a class="oc-url" href="${esc(o.url)}" target="_blank" rel="noopener noreferrer" data-res-title="${title}">打开链接 <span>↗</span></a>` : '<span class="oc-url oc-no-url">未附链接</span>';
    return `<article class="output-card" data-output-id="${esc(o.id)}">
      <div class="oc-side"><span class="out-type ${cls}">${esc(o.type)}</span><span class="oc-date">${esc(o.date)}</span></div>
      <div class="oc-main">
        <h3 class="oc-title">${outputLinkHTML(o)}</h3>
        <div class="oc-meta"><button type="button" class="oc-skill" data-output-skill="${s.id}" title="查看这个技能的卡片">${esc(`M${d.num} · ${d.title} / ${s.title}`)} <span>→</span></button>${href}</div>
        ${o.note ? `<p class="oc-note">${esc(o.note)}</p>` : ''}
      </div>
      <button type="button" class="oc-del" data-output-del="${esc(o.id)}" aria-label="删除产出：${title}" title="删除这条记录">删除</button>
    </article>`;
  }
  function renderOutputsList() {
    const box = document.getElementById('outputList');
    if (box) {
      const list = filteredOutputs();
      if (!list.length) {
        box.innerHTML = state.outputs.length
          ? '<div class="empty-state">没有匹配的产出记录。<br>试试切换类型，或者清空搜索。</div>'
          : '<div class="empty-state">还没有产出记录。<br>第一篇分享、第一条视频或第一篇文章，都从上面开始。</div>';
      } else {
        box.innerHTML = `<div class="output-list">${list.map(outputCardHTML).join('')}</div>`;
      }
    }
    const count = document.getElementById('outputResultCount');
    if (count) count.innerHTML = `找到 <b>${filteredOutputs().length}</b> 条 / 共 ${state.outputs.length} 条`;
  }
  function renderOutputs() {
    const g = globalStats();
    const covered = new Set(state.outputs.map(o => o.skillId)).size;
    const typeCounts = { all: state.outputs.length };
    OUTPUT_TYPES.forEach(t => { typeCounts[t] = state.outputs.filter(o => o.type === t).length; });
    const skillOptions = domains.map(d => {
      const items = skills.filter(s => s.domain === d.id).map(s => `<option value="${s.id}" ${state.outputSkillDraft === s.id ? 'selected' : ''}>${esc(s.id.toUpperCase() + ' · ' + s.title)}</option>`).join('');
      return `<optgroup label="${esc('M' + d.num + ' ' + d.title)}">${items}</optgroup>`;
    }).join('');
    const kbText = kbOnline ? '已连接 · 自动保存' : (storageOK ? '未连接 · 本机存储' : '未连接 · 预览不保存');
    const typeChips = ['all', ...OUTPUT_TYPES].map(t => `<button type="button" class="chip ${state.outputsFilter.type === t ? 'active' : ''}" data-output-type="${t}">${t === 'all' ? '全部' : esc(t)}<span class="chip-count">${typeCounts[t] || 0}</span></button>`).join('');
    return `<section class="view" id="view-outputs">
      <div class="page-head">
        <span class="kicker">Output Log · 2027</span>
        <h1>产出记录</h1>
        <p>把学到的讲出去、做出来。每一篇<strong>文章</strong>、每一条<strong>视频</strong>、每一次<strong>分享</strong>、每一个<strong>项目</strong>，都记到对应的技能节点上，成为点亮「作品」和「传授」两盏灯的证据。<strong>2027 年，点亮全部 56 个节点、224 盏灯。</strong></p>
        <div class="page-meta"><span>已记录产出 <b>${state.outputs.length}</b> 条</span><span>覆盖技能 <b>${covered}</b> / ${skills.length}</span><span>已点亮 <b>${g.lit}</b> / ${g.max} 灯</span><span>知识库同步 <b class="${kbOnline ? 'kb-on-text' : ''}">${kbText}</b></span></div>
      </div>
      <div class="output-layout">
        <section class="output-form-card" id="outputFormCard">
          <div class="of-head"><span class="of-kicker">New Output</span><h2>记一条新产出</h2><p>记录挂在具体技能上；点亮哪一盏灯，仍由你亲手确认。</p></div>
          <form id="outputForm" class="output-form" novalidate>
            <label class="of-field of-wide" for="outSkill"><span>关联技能</span><select id="outSkill" name="skillId" required>${skillOptions}</select></label>
            <label class="of-field" for="outType"><span>类型</span><select id="outType" name="type">${OUTPUT_TYPES.map(t => `<option value="${t}">${t}</option>`).join('')}</select></label>
            <label class="of-field" for="outDate"><span>日期</span><input id="outDate" name="date" type="date" value="${todayStr()}"></label>
            <label class="of-field of-wide" for="outTitle"><span>标题</span><input id="outTitle" name="title" type="text" maxlength="140" placeholder="例如：把 Agent 循环讲清楚：从 ReAct 到最小可用实现" autocomplete="off" required></label>
            <label class="of-field of-wide" for="outUrl"><span>链接（可选）</span><input id="outUrl" name="url" type="url" maxlength="500" placeholder="https://…（公众号、B 站、GitHub、飞书文档）" autocomplete="off"></label>
            <label class="of-field of-wide" for="outNote"><span>备注 / 反馈（可选）</span><input id="outNote" name="note" type="text" maxlength="300" placeholder="平台、收获、反馈或复盘一句话" autocomplete="off"></label>
            <div class="of-actions"><button type="button" class="btn accent" id="outSubmit" data-output-submit>记到技能树上 <span class="btn-arrow">→</span></button><span class="of-hint">${kbOnline ? '保存后会自动写入知识库，并同步到技能卡。' : '当前未连接知识库：先保存在本机浏览器，可导出备份。'}</span></div>
          </form>
        </section>
        <div class="output-side">
          <div class="output-tip"><b>怎么用</b><p>也可以直接在技能树里点某个技能卡上的「＋ 记录产出」，会自动选中对应技能。产出发布后，回到技能卡亲手点亮「作品」或「传授」。</p></div>
          <div class="output-tip"><b>同步到知识库</b><p>启动 <code>启动Agent技能书.cmd</code> 后，记录会自动保存到知识库的《Agent 技能书-产出与点亮记录》。离线时请用顶部「导出学习报告」备份。</p></div>
        </div>
      </div>
      <div class="filter-panel output-filter">
        <div class="filter-row"><span class="filter-label">类型</span>${typeChips}</div>
        <div class="filter-row"><div class="search-box"><input id="outputSearch" type="search" placeholder="搜索标题、技能、备注或日期…" value="${esc(state.outputsFilter.q)}" aria-label="搜索产出记录" autocomplete="off"></div><span class="result-line" id="outputResultCount"></span></div>
      </div>
      <div id="outputList"></div>
    </section>`;
  }
  function addOutput(form) {
    const els = form.elements;
    const skillId = els.skillId ? els.skillId.value : '';
    const type = els.type && OUTPUT_TYPES.includes(els.type.value) ? els.type.value : '其他';
    const title = String(els.title.value || '').trim();
    const rawUrl = String(els.url.value || '').trim();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(els.date.value || '') ? els.date.value : todayStr();
    const note = String(els.note.value || '').trim();
    if (!byId[skillId]) { toast('请选择要关联的技能'); return; }
    if (!title) { toast('请填写产出标题'); if (els.title.focus) els.title.focus(); return; }
    let url = '';
    if (rawUrl) {
      const nu = normalizeUrl(rawUrl);
      if (!nu) { toast('链接格式不正确，请填写 http(s) 地址'); if (els.url.focus) els.url.focus(); return; }
      url = nu;
    }
    state.outputs.push({
      id: 'out-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      skillId, type, title: title.slice(0, 140), url, date: date, note: note.slice(0, 300), createdAt: new Date().toISOString(),
    });
    state.outputSkillDraft = skillId;
    save();
    renderCurrent();
    toast(kbOnline ? '已记录到技能树，并保存到知识库' : '已记录到技能树（保存在本机）');
  }
  function deleteOutput(id) {
    const o = state.outputs.find(x => x.id === id);
    if (!o) return;
    state.outputs = state.outputs.filter(x => x.id !== id);
    save();
    renderCurrent();
    toast('已删除产出记录');
  }
  function openOutputForm(skillId) {
    if (!byId[skillId]) return;
    state.outputSkillDraft = skillId;
    state.tab = 'outputs';
    try { history.replaceState(null, '', '#outputs'); } catch (e) { /* ignore */ }
    renderCurrent();
    requestAnimationFrame(() => {
      const form = document.getElementById('outputFormCard');
      const sel = document.getElementById('outSkill');
      if (sel) sel.value = skillId;
      const title = document.getElementById('outTitle');
      if (title) title.focus({ preventScroll: true });
      if (form) form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  // ---------- overview ----------
  function renderOverview() {
    const g = globalStats();
    const pct = Math.round(g.lit / g.max * 100);
    return `<section class="view" id="view-overview">
      <div class="hero">
        <div class="hero-copy">
          <span class="eyebrow">2027 · Personal Learning Atlas</span>
          <h1>把 Agent 学成<br><em>一套可交付的能力</em></h1>
          <p class="hero-lead">这不是一份收藏夹，而是一张能<strong>点亮</strong>的能力地图。从 Transformer 到 MCP、RAG、记忆与多 Agent，<strong>56 个技能节点</strong>用「概念 / 实操 / 作品 / 传授」四维验证——边学边做，把知识走成作品。</p>
          <div class="hero-cta">
            <button type="button" class="btn accent lg" data-tab="map">打开全景地图 <span class="btn-arrow">→</span></button>
            <button type="button" class="btn lg" data-tab="tree">开始点亮技能</button>
            <span class="hero-note">56 技能 · 224 灯 · 14 周</span>
          </div>
        </div>
        <aside class="hero-panel" aria-label="学习进度">
          <div class="hp-top"><span class="hp-dot">Learning Progress</span><span>${esc(meta.version)}</span></div>
          <div class="hp-number"><b>${g.lit}</b><span>/ ${g.max} 盏灯</span></div>
          <div class="hp-label">已掌握 <b>${g.mastered}</b> / ${g.skills} 项技能 · 已记录产出 <b>${state.outputs.length}</b> 条 · ${kbOnline ? '已连接知识库，自动保存' : '进度保存在本机'}</div>
          <div class="hp-bar"><i style="width:${pct}%"></i></div>
          <div class="hp-dims">${dims.map(d => `<div class="hp-dim"><i></i><div><b>${esc(d.label)}</b>${esc(d.desc)}</div></div>`).join('')}</div>
        </aside>
      </div>

      <div class="stats-row">
        <div class="stat-card"><b>8</b><div><span>领域模块</span><small>从模型底层到企业交付</small></div></div>
        <div class="stat-card"><b>56</b><div><span>技能节点</span><small>每个都有四维验收标准</small></div></div>
        <div class="stat-card"><b>224</b><div><span>掌握之灯</span><small>四灯全亮才算「掌握」</small></div></div>
        <div class="stat-card"><b>14<span style="font-size:14px;font-family:var(--sans);color:var(--muted)"> 周</span></b><div><span>建议路线</span><small>约 114 小时 · 4 个实战作品</small></div></div>
      </div>

      <section class="section">
        <div class="section-head"><div><span class="kicker">The Skill Tree</span><h2>一棵能力树，八个分支</h2><p>从根节点向下，8 个领域分支托起 56 个技能叶片。叶片上的四颗小灯，就是「概念 / 实操 / 作品 / 传授」四维掌握度；点任意领域或叶片，直达对应的技能卡。</p></div><div class="head-actions"><button type="button" class="btn" data-tab="tree">打开技能卡列表 <span class="btn-arrow">→</span></button></div></div>
        ${capTreeHTML()}
      </section>

      <section class="section">
        <div class="section-head"><div><span class="kicker">How it works</span><h2>四维掌握法</h2><p>不用「看完了」骗自己。每一项技能，都在这四个维度上逐一点亮；四盏全亮，才算真正掌握。</p></div></div>
        <div class="rule-grid">${dims.map((d, i) => `<div class="rule-card"><div class="rule-num">0${i + 1}</div><h3>${esc(d.label)}</h3><p>${esc(d.desc)}</p></div>`).join('')}</div>
      </section>

      <section class="section">
        <div class="section-head"><div><span class="kicker">The Map</span><h2>八大领域，一张全景</h2><p>从「模型为什么能」到「系统怎么上线」，每一层都承接上一层，又回到真实交付。</p></div><div class="head-actions"><button type="button" class="btn" data-tab="map">雷达复盘 <span class="btn-arrow">→</span></button></div></div>
        <div class="domain-grid">${domains.map(domainCardHTML).join('')}</div>
      </section>

      <section class="section">
        <div class="section-head"><div><span class="kicker">The Path</span><h2>五阶段，14 周</h2><p>每个阶段都有可验收的输出（Gate），通过再往前走。需要纵览时看路线，遇到问题回到技能树补灯。</p></div><div class="head-actions"><button type="button" class="btn" data-tab="path">查看完整路线 <span class="btn-arrow">→</span></button></div></div>
        <div class="phase-rail">${phases.map(phaseMiniHTML).join('')}</div>
      </section>

      <section class="section">
        <div class="section-head"><div><span class="kicker">Proof of Work</span><h2>用四个作品证明</h2><p>作品是能力的证据。每个作品都配有交付物与验收任务，完成一项勾一项。</p></div><div class="head-actions"><button type="button" class="btn" data-tab="lab">进入实战工坊 <span class="btn-arrow">→</span></button></div></div>
        <div class="project-strip">${projects.map(projectMiniHTML).join('')}</div>
      </section>

      <section class="section">
        <div class="section-head"><div><span class="kicker">Output Log · 2027</span><h2>把每一次分享，都记在树上</h2><p>文章、视频、分享、项目都挂在具体技能下，是点亮「作品」和「传授」两盏灯的证据。2027 年，点亮全部 224 盏灯。</p></div><div class="head-actions"><button type="button" class="btn" data-tab="outputs">打开产出记录 <span class="btn-arrow">→</span></button></div></div>
        <div class="output-overview">
          <div class="oo-stat"><b>${state.outputs.length}</b><span>已记录产出</span></div>
          <div class="oo-stat"><b>${new Set(state.outputs.map(o => o.skillId)).size}</b><span>覆盖技能 / ${skills.length}</span></div>
          <div class="oo-stat"><b>${g.lit}</b><span>已点亮 / ${g.max} 灯</span></div>
          <div class="oo-recent">${state.outputs.length
            ? allOutputsSorted().slice(0, 2).map(o => `<div class="oo-item"><span class="out-type ${outputTypeClass(o.type)}">${esc(o.type)}</span><span class="oo-title">${esc(o.title)}</span><small>${esc(o.date)}</small></div>`).join('')
            : '<p>还没有产出记录。从一篇文章、一次分享开始。</p>'}</div>
        </div>
      </section>
    </section>`;
  }

  // ---------- map ----------
  function renderMap() {
    const g = globalStats();
    return `<section class="view" id="view-map">
      <div class="page-head">
        <span class="kicker">Panorama Map</span>
        <h1>全景地图</h1>
        <p>雷达越满，说明这条能力线越扎实。八个领域相互关联：<strong>底层模型</strong>给你判断力，<strong>上下文、RAG、Agent、工具、记忆</strong>给你构造力，<strong>评测与交付</strong>让能力真正可上线。</p>
        <div class="page-meta"><span>已点亮 <b>${g.lit}</b> / ${g.max} 灯</span><span>已掌握 <b>${g.mastered}</b> / ${g.skills} 项</span><span>点击领域卡片 → 进入技能树</span></div>
      </div>
      <div class="map-grid">
        <div class="radar-panel">
          <div class="rp-head"><h3>能力雷达</h3><span>8 AXES · 0—100%</span></div>
          <div class="radar-wrap"><canvas id="radarCanvas" aria-label="八大领域掌握度雷达图"></canvas></div>
          <div class="radar-legend"><span><i class="legend-dot"></i>当前点亮</span><span><i class="legend-dot full"></i>满分边界</span></div>
        </div>
        <div class="map-side">
          <div class="domain-grid">${domains.map(domainCardHTML).join('')}</div>
          <div class="map-note"><b>如何读这张图</b>每个轴代表一个领域，刻度为该领域 7 个技能、共 28 盏灯的点亮比例。不要追「形状好看」：先补最影响你当前作品的短板，再回来复测。</div>
        </div>
      </div>
    </section>`;
  }
  function drawRadar() {
    const canvas = document.getElementById('radarCanvas');
    if (!canvas) return;
    const wrap = canvas.parentElement;
    const rect = wrap.getBoundingClientRect();
    const w = Math.max(280, Math.round(rect.width));
    const h = Math.max(320, Math.round(rect.height || 390));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr; canvas.height = h * dpr;
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;
    const R = Math.max(70, Math.min(w * 0.32, h * 0.30));
    const N = domains.length;
    const angle = i => -Math.PI / 2 + i * 2 * Math.PI / N;
    const pt = (i, r) => [cx + Math.cos(angle(i)) * r, cy + Math.sin(angle(i)) * r];
    // rings
    [0.25, 0.5, 0.75, 1].forEach((k, idx) => {
      ctx.beginPath();
      for (let i = 0; i < N; i++) {
        const [x, y] = pt(i, R * k);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = idx === 3 ? 'rgba(60, 48, 32, 0.24)' : 'rgba(60, 48, 32, 0.12)';
      ctx.lineWidth = 1;
      ctx.stroke();
    });
    // axes
    for (let i = 0; i < N; i++) {
      const [x, y] = pt(i, R);
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y);
      ctx.strokeStyle = 'rgba(60, 48, 32, 0.10)'; ctx.lineWidth = 1; ctx.stroke();
    }
    // values
    const vals = domains.map(d => {
      const st = domainStats(d.id);
      return st.max ? st.lit / st.max : 0;
    });
    ctx.beginPath();
    vals.forEach((v, i) => {
      const [x, y] = pt(i, R * Math.max(0.015, v));
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(182, 78, 42, 0.17)';
    ctx.fill();
    ctx.strokeStyle = '#b64e2a'; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke();
    // points
    vals.forEach((v, i) => {
      const [x, y] = pt(i, R * Math.max(0.015, v));
      ctx.beginPath(); ctx.arc(x, y, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = '#fbf8f1'; ctx.fill();
      ctx.strokeStyle = '#b64e2a'; ctx.lineWidth = 2; ctx.stroke();
    });
    // labels
    vals.forEach((v, i) => {
      const a = angle(i);
      const lr = R + 20;
      const x = cx + Math.cos(a) * lr;
      const y = cy + Math.sin(a) * lr;
      const st = domainStats(domains[i].id);
      const cos = Math.cos(a), sin = Math.sin(a);
      ctx.textAlign = Math.abs(cos) < 0.25 ? 'center' : (cos > 0 ? 'left' : 'right');
      ctx.textBaseline = 'middle';
      const shift = Math.abs(cos) < 0.25 ? (sin > 0 ? 8 : -8) : 0;
      ctx.font = '600 12px "Noto Sans SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#1c2733';
      ctx.fillText(domains[i].short, x, y + shift - 7);
      ctx.font = '10px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = '#8a7f6d';
      ctx.fillText(`${st.lit}/${st.max}`, x, y + shift + 8);
    });
  }

  // ---------- tree ----------
  function filterChip(attr, value, label, active, count) {
    return `<button type="button" class="chip ${active ? 'active' : ''}" data-${attr}="${value}">${esc(label)}${count != null ? `<span class="chip-count">${count}</span>` : ''}</button>`;
  }
  function treeChipsHTML() {
    const f = state.filters;
    const domChips = filterChip('filter-domain', 'all', '全部', f.domain === 'all', skills.length) +
      domains.map(d => filterChip('filter-domain', d.id, `${d.num} ${d.short}`, f.domain === d.id, skills.filter(s => s.domain === d.id).length)).join('');
    const kindChips = filterChip('filter-kind', 'all', '全部', f.kind === 'all', skills.length) +
      Object.keys(kinds).map(k => filterChip('filter-kind', k, kinds[k].short, f.kind === k, skills.filter(s => s.kind === k).length)).join('');
    const statusChips = Object.keys(STATE_NAMES).map(st => {
      const count = skills.filter(s => {
        const l = lightsOf(s.id);
        return st === 'all' || (st === 'todo' && l === 0) || (st === 'doing' && l > 0 && l < 15) || (st === 'done' && l === 15);
      }).length;
      return filterChip('filter-status', st, STATE_NAMES[st], f.status === st, count);
    }).join('');
    return { domChips, kindChips, statusChips };
  }
  function matchesFilters(s) {
    const f = state.filters;
    if (f.domain !== 'all' && s.domain !== f.domain) return false;
    if (f.kind !== 'all' && s.kind !== f.kind) return false;
    const l = lightsOf(s.id);
    if (f.status === 'todo' && l !== 0) return false;
    if (f.status === 'doing' && !(l > 0 && l < 15)) return false;
    if (f.status === 'done' && l !== 15) return false;
    const q = f.q.trim().toLowerCase();
    if (q && !s._text.includes(q)) return false;
    return true;
  }
  function filteredSkills() { return skills.filter(matchesFilters); }
  function skillCardHTML(s) {
    const d = domainById[s.domain];
    const l = lightsOf(s.id);
    const mastered = l === 15;
    const outs = outputsOf(s.id);
    const lightButtons = dims.map((dim, i) => {
      const on = (l >> i) & 1;
      return `<button type="button" class="light-btn ${on ? 'on' : ''}" data-skill="${s.id}" data-dim="${i}" aria-pressed="${on ? 'true' : 'false'}" title="${esc(dim.label)}：${esc(dim.desc)}"><span class="light-dot"></span><span>${esc(dim.label)}</span></button>`;
    }).join('');
    const prereqHTML = s.prereq.length ? `<div class="sd-prereq"><span>前置</span>${s.prereq.map(id => `<button type="button" data-skill-jump="${id}">${esc(byId[id].title)} ↗</button>`).join('')}</div>` : '';
    const resHTML = s.resources.map(id => {
      const r = resById[id];
      const ico = r.platform === 'bilibili' ? '▶' : r.platform === 'github' ? '◈' : '▤';
      return `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" data-res-title="${esc(r.title)}"><span class="r-ico ${r.platform}">${ico}</span>${esc(r.title)}</a>`;
    }).join('');
    return `<article class="skill-card ${mastered ? 'mastered' : ''}" id="skill-${s.id}" data-skill-card="${s.id}">
      <div class="sc-top"><span class="kind-pill ${s.kind}">${esc(kinds[s.kind].label)}</span><span class="level-tag">${esc(s.level)}</span><span class="sc-code">${s.id.toUpperCase()}</span></div>
      <h3 class="sc-title">${esc(s.title)}</h3>
      <p class="sc-summary">${esc(s.summary)}</p>
      <div class="sc-tags">${s.tags.map(t => `<span class="sc-tag">${esc(t)}</span>`).join('')}</div>
      <div class="lights" role="group" aria-label="${esc(s.title)} 的四个掌握维度">${lightButtons}</div>
      <div class="sc-output-row"><button type="button" class="output-add-btn" data-output-add="${s.id}">＋ 记录产出</button><span class="sc-output-count">${outs.length ? `已记录 ${outs.length} 条产出` : '分享 · 视频 · 文章 · 项目'}</span></div>
      <details class="skill-detail" data-detail="${s.id}" ${openDetails.has(s.id) ? 'open' : ''}>
        <summary>学习卡 · 关键句 / 三步实操 / 验收标准</summary>
        <div class="sd-body">
          <div class="sd-key">${esc(s.key)}</div>
          <div class="sd-block"><h4>三步实操</h4><ol>${s.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>
          <div class="sd-block"><h4>过关标准</h4><ul>${s.pass.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
          <div class="sd-block"><h4>学习资源 <span style="font-weight:400;text-transform:none;letter-spacing:0">（${s.resources.length}）</span></h4><div class="sd-res">${resHTML}</div></div>
          <div class="sd-block sd-outputs"><h4>我的产出（${outs.length}）</h4>${outs.length ? `<div class="sd-output-list">${outputsOfSkillHTML(s)}</div>` : '<p class="sd-output-empty">还没有记录。分享、视频、文章、项目都可以记在这里。</p>'}</div>
          ${prereqHTML}
        </div>
      </details>
    </article>`;
  }
  function treeListHTML() {
    const list = filteredSkills();
    if (!list.length) {
      return `<div class="empty-state">没有匹配的技能。<br>试试清空搜索，或者 <button type="button" class="linklike" data-action="clear-tree-filters">清空全部筛选</button>。</div>`;
    }
    return domains.map(d => {
      const items = list.filter(s => s.domain === d.id);
      if (!items.length) return '';
      const st = domainStats(d.id);
      const pct = st.max ? Math.round(st.lit / st.max * 100) : 0;
      return `<section class="skill-group sg-${d.id} dc-${d.id}" data-domain-group="${d.id}">
        <header class="sg-head">
          <div class="sg-title"><span class="sg-num">M${d.num}</span><h3>${esc(d.title)}</h3><span>${esc(d.subtitle)}</span></div>
          <div class="sg-progress"><div class="bar"><i data-group-bar="${d.id}" style="width:${pct}%"></i></div><span data-group-count="${d.id}"><b>${st.lit}</b> / ${st.max} 灯 · <b>${st.mastered}</b> 掌握 / ${st.count}</span></div>
        </header>
        <div class="skills-grid">${items.map(skillCardHTML).join('')}</div>
      </section>`;
    }).join('');
  }
  function renderTree() {
    const g = globalStats();
    const chips = treeChipsHTML();
    return `<section class="view" id="view-tree">
      <div class="page-head">
        <span class="kicker">Skill Tree</span>
        <h1>技能树 <span style="font-family:var(--mono);font-size:14px;color:var(--muted);font-weight:400;letter-spacing:0">56 NODES · 224 LIGHTS</span></h1>
        <p>每个技能都有四个可验收的维度。<strong>概念 → 实操 → 作品 → 传授</strong>，点一盏记一盏；展开学习卡，有步骤、验收标准与直达资源。四盏全亮，才标记「已掌握」。</p>
        <div class="page-meta"><span>已点亮 <b id="treeLitCount">${g.lit}</b> / ${g.max} 灯</span><span>已掌握 <b id="treeMasteredCount">${g.mastered}</b> / ${g.skills} 项</span><span id="treePageCount">当前显示 ${filteredSkills().length} 项</span></div>
      </div>
      ${capTreeHTML()}
      <div class="filter-panel">
        <div class="filter-row">
          <div class="search-box"><input id="treeSearch" type="search" placeholder="搜索技能、关键词或标签…" value="${esc(state.filters.q)}" aria-label="搜索技能" autocomplete="off"></div>
          <button type="button" class="btn ghost" data-action="expand-all">展开全部</button>
          <button type="button" class="btn ghost" data-action="collapse-all">收起全部</button>
        </div>
        <div class="filter-row" role="group" aria-label="按领域筛选"><span class="filter-label">领域</span>${chips.domChips}</div>
        <div class="filter-row"><span class="filter-label">类型</span>${chips.kindChips}<span class="filter-label" style="margin-left:8px">状态</span>${chips.statusChips}</div>
        <div class="result-line"><span id="treeResultCount">找到 <b>${filteredSkills().length}</b> 个技能</span><span>点一次点亮，再点一次熄灭 · 进度自动保存在本机</span></div>
      </div>
      <div id="treeList">${treeListHTML()}</div>
    </section>`;
  }
  function applyTreeFilters() {
    const list = filteredSkills();
    const treeList = document.getElementById('treeList');
    if (treeList) treeList.innerHTML = treeListHTML();
    const countEl = document.getElementById('treeResultCount');
    if (countEl) countEl.innerHTML = `找到 <b>${list.length}</b> 个技能`;
    const pageCount = document.getElementById('treePageCount');
    if (pageCount) pageCount.textContent = `当前显示 ${list.length} 项`;
    document.querySelectorAll('[data-filter-domain]').forEach(b => b.classList.toggle('active', b.dataset.filterDomain === state.filters.domain));
    document.querySelectorAll('[data-filter-kind]').forEach(b => b.classList.toggle('active', b.dataset.filterKind === state.filters.kind));
    document.querySelectorAll('[data-filter-status]').forEach(b => b.classList.toggle('active', b.dataset.filterStatus === state.filters.status));
  }
  function syncTreeProgress() {
    if (state.tab !== 'tree') return;
    const g = globalStats();
    const litEl = document.getElementById('treeLitCount');
    const masteredEl = document.getElementById('treeMasteredCount');
    if (litEl) litEl.textContent = g.lit;
    if (masteredEl) masteredEl.textContent = g.mastered;
    domains.forEach(d => {
      const group = document.querySelector(`[data-domain-group="${d.id}"]`);
      if (!group) return;
      const st = domainStats(d.id);
      const pct = st.max ? Math.round(st.lit / st.max * 100) : 0;
      const bar = group.querySelector(`[data-group-bar="${d.id}"]`);
      const count = group.querySelector(`[data-group-count="${d.id}"]`);
      if (bar) bar.style.width = pct + '%';
      if (count) count.innerHTML = `<b>${st.lit}</b> / ${st.max} 灯 · <b>${st.mastered}</b> 掌握 / ${st.count}`;
    });
    syncCapTrees();
    updateTabCount();
  }
  function syncCapTrees() {
    const g = globalStats();
    document.querySelectorAll('[data-cap-root-meta]').forEach(el => {
      el.innerHTML = `<b>${g.lit}</b> / ${g.max} 灯 · ${g.mastered} / ${g.skills} 掌握`;
    });
    domains.forEach(d => {
      const st = domainStats(d.id);
      document.querySelectorAll(`[data-cap-domain-count="${d.id}"]`).forEach(el => { el.textContent = `${st.lit}/${st.max}`; });
    });
    skills.forEach(s => {
      const l = lightsOf(s.id);
      document.querySelectorAll(`[data-cap-leaf="${s.id}"]`).forEach(el => {
        el.classList.toggle('mastered', l === 15);
        el.querySelectorAll('.ct-dots i').forEach((dot, i) => dot.classList.toggle('on', ((l >> i) & 1) === 1));
      });
    });
  }
  function centerCapTrees() {
    document.querySelectorAll('.ct-scroll').forEach(el => {
      if (el.scrollWidth > el.clientWidth + 2) el.scrollLeft = Math.round((el.scrollWidth - el.clientWidth) / 2);
    });
  }
  function toggleLight(skillId, dim) {
    if (!byId[skillId] || dim < 0 || dim > 3) return;
    state.lights[skillId] = lightsOf(skillId) ^ (1 << dim);
    save();
    const card = document.getElementById('skill-' + skillId);
    if (card) {
      const btn = card.querySelector(`[data-skill="${skillId}"][data-dim="${dim}"]`);
      if (btn) {
        const on = bitOn(skillId, dim);
        btn.classList.toggle('on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      card.classList.toggle('mastered', isMastered(skillId));
      const lights = lightsOf(skillId);
      if (lights === 15 && document.activeElement === btn) toast('四盏全亮：「' + byId[skillId].title + '」已掌握');
    }
    syncTreeProgress();
  }
  function updateTabCount() {
    const el = document.getElementById('tabCountTree');
    if (el) { const g = globalStats(); el.textContent = `${g.lit}/${g.max}`; }
    const out = document.getElementById('tabCountOutputs');
    if (out) out.textContent = String(state.outputs.length);
  }

  // ---------- roadmap ----------
  function phaseCardHTML(p) {
    const st = phaseStats(p);
    const pct = st.max ? Math.round(st.lit / st.max * 100) : 0;
    const skillChips = p.skills.map(id => {
      const s = byId[id];
      const l = lightsOf(id);
      const dots = dims.map((_, i) => `<i class="${(l >> i) & 1 ? 'on' : ''}"></i>`).join('');
      return `<button type="button" class="mini-skill ${l === 15 ? 'full' : ''}" data-skill-jump="${id}" title="${esc(s.title)}"><span class="ms-dots">${dots}</span>${esc(s.title)}</button>`;
    }).join('');
    const projChips = p.projects.map(pid => `<button type="button" data-project-jump="${pid}">实战 ${esc(projectById[pid].num)} · ${esc(projectById[pid].title)} →</button>`).join('');
    return `<section class="phase-card" id="phase-${p.id}">
      <div class="phase-node"><span class="circle">${esc(p.num)}</span><span>${esc(p.weeks)}</span></div>
      <div class="phase-body">
        <div class="pb-head">
          <div><div class="pb-kicker">PHASE ${esc(p.num)} · ${esc(p.weeks)} · 约 ${p.hours} 小时</div><h2>${esc(p.title)}<small>${esc(p.tagline)}</small></h2></div>
          <div class="pb-progress"><b>${st.lit}</b><span> / ${st.max} 灯</span><div class="pb-bar"><i style="width:${pct}%"></i></div><span>${st.mastered} 项已掌握</span></div>
        </div>
        <p class="pb-summary">${esc(p.summary)}</p>
        <div class="pb-block"><h4>学完能做到</h4><ul class="pb-outcomes">${p.outcomes.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
        <div class="pb-block"><h4>阶段验收 Gate</h4><ul class="pb-gate">${p.gate.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
        <div class="pb-block"><h4>${p.skills.length} 个技能节点</h4><div class="pb-skills">${skillChips}</div></div>
        ${projChips ? `<div class="pb-block"><h4>配套实战</h4><div class="pb-projects">${projChips}</div></div>` : ''}
      </div>
    </section>`;
  }
  function renderPath() {
    const g = globalStats();
    const totalHours = phases.reduce((a, p) => a + p.hours, 0);
    return `<section class="view" id="view-path">
      <div class="page-head">
        <span class="kicker">Learning Path</span>
        <h1>学习路线</h1>
        <p>14 周不是硬性课表，而是一条<strong>从输入到输出</strong>的主线：先建立模型直觉，再把 RAG 与 Agent 做出来，最后用评测、安全与交付把它变成作品。可按自己的节奏伸缩，但每阶段的 Gate 不要跳。</p>
        <div class="page-meta"><span>5 个阶段</span><span>14 周建议节奏</span><span>约 <b>${totalHours}</b> 小时</span><span>当前 <b>${g.lit}</b> / ${g.max} 灯</span></div>
      </div>
      <div class="roadmap-top">
        <div class="rhythm-panel">
          <h3>14 周节奏建议</h3>
          <p>把学习挂在固定时段，而不是「有空再说」。以下按每周约 8 小时设计，可按工作强度前后挪动。</p>
          <div class="rhythm-list">
            <div class="rhythm-item"><b>主线</b><span>每周读 / 看 1–2 个核心资源，只挑与本周技能强相关的部分；看不懂的先记问题，不从头刷完。</span></div>
            <div class="rhythm-item"><b>动手</b><span>每个技能至少跑通一遍最小实操，把结果和失败写进学习记录；能跑优先于好看。</span></div>
            <div class="rhythm-item"><b>作品</b><span>第 6 周开始每两周推进一个作品；学到的技能立刻在作品里用一次，才算真正点亮。</span></div>
            <div class="rhythm-item"><b>复盘</b><span>每两周回全景地图看一次，补最影响作品的短板；阶段 Gate 通过再进入下一阶段。</span></div>
          </div>
          <div class="rhythm-total"><b>${totalHours}h</b><span>≈ 每周 8 小时 · 保留 1 个缓冲周给工作与生活</span></div>
        </div>
        <div class="rhythm-panel">
          <h3>使用方式</h3>
          <div class="rhythm-list">
            <div class="rhythm-item"><b>01</b><span>在「技能树」按领域点击四维灯；展开学习卡看步骤与验收标准。</span></div>
            <div class="rhythm-item"><b>02</b><span>每个阶段结束前，对照 Gate 做一次自测；没过的项回到对应技能补灯。</span></div>
            <div class="rhythm-item"><b>03</b><span>作品任务在「实战工坊」逐项勾选；每个作品都写 README 与复盘。</span></div>
            <div class="rhythm-item"><b>04</b><span>每两周打开「全景地图」看雷达，记录一条「这周最值钱的收获」。</span></div>
          </div>
        </div>
      </div>
      <div class="roadmap">${phases.map(phaseCardHTML).join('')}</div>
    </section>`;
  }

  // ---------- lab ----------
  function projectCardHTML(p) {
    const st = projectStats(p);
    const pct = st.total ? Math.round(st.done / st.total * 100) : 0;
    const arr = state.projectTasks[p.id] || [];
    const tasksHTML = p.tasks.map((t, i) => `<label class="pc-task"><input type="checkbox" data-proj-task="${p.id}:${i}" ${arr[i] ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('');
    const skillChips = p.skills.map(id => `<button type="button" data-skill-jump="${id}">${esc(byId[id].title)}</button>`).join('');
    const resLinks = p.resources.map(id => {
      const r = resById[id];
      const ico = r.platform === 'bilibili' ? '▶' : r.platform === 'github' ? '◈' : '▤';
      return `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" data-res-title="${esc(r.title)}"><span>${ico}</span>${esc(r.title)}</a>`;
    }).join('');
    return `<article class="project-card" id="project-${p.id}">
      <div class="pc-top"><span class="pc-num">${esc(p.num)}</span><span class="pc-stage">${esc(p.stage)} · ${esc(p.hours)}</span></div>
      <h2 class="pc-title">${esc(p.title)}</h2>
      <div class="pc-tagline">${esc(p.tagline)}</div>
      <p class="pc-summary">${esc(p.summary)}</p>
      <div class="pc-meta"><span>涉及技能 <b>${p.skills.length}</b> 项</span><span>验收任务 <b>${st.done}/${st.total}</b></span><span>交付物 <b>${p.deliverables.length}</b> 项</span></div>
      <div class="pc-block"><h4>验收任务 · 完成一项勾一项</h4><div class="pc-tasks">${tasksHTML}</div>
        <div class="pc-progress"><div class="bar"><i style="width:${pct}%"></i></div><span>${pct}%</span></div>
      </div>
      <div class="pc-block"><h4>交付物</h4><ul class="pc-deliverables">${p.deliverables.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div class="pc-block"><h4>用到的技能</h4><div class="pc-skills">${skillChips}</div></div>
      <div class="pc-block"><h4>起步资源</h4><div class="pc-res">${resLinks}</div></div>
    </article>`;
  }
  function renderLab() {
    const g = globalStats();
    return `<section class="view" id="view-lab">
      <div class="page-head">
        <span class="kicker">Studio</span>
        <h1>实战工坊</h1>
        <p>四个项目，从最小闭环走到<strong>可上线的多 Agent 系统</strong>。每个项目都写清了交付物、验收任务与起步资源——做完一个，再做一个。作品是能力最好的证据。</p>
        <div class="page-meta"><span>4 个作品</span><span>任务完成 <b id="labTaskCount">${g.pDone}</b> / ${g.pTotal}</span><span>已掌握 <b>${g.mastered}</b> / ${g.skills} 项技能</span></div>
      </div>
      <div class="lab-grid">${projects.map(projectCardHTML).join('')}</div>
    </section>`;
  }

  // ---------- library ----------
  function renderLibraryList() {
    const wrap = document.getElementById('libList');
    if (!wrap) return;
    const q = state.lib.q.trim().toLowerCase();
    const platform = state.lib.platform;
    const filtered = resources.filter(r => {
      if (platform !== 'all' && r.platform !== platform) return false;
      if (!q) return true;
      return [r.title, r.desc, r.author, r.meta].join(' ').toLowerCase().includes(q);
    });
    const order = ['bilibili', 'github', 'doc'];
    let html = '';
    order.forEach(p => {
      if (platform !== 'all' && platform !== p) return;
      const items = filtered.filter(r => r.platform === p);
      if (!items.length) return;
      html += `<section class="lib-section"><div class="lib-section-head"><h2>${esc(PLATFORM_NAMES[p].replace(' / 论文', ''))}</h2><span>${items.length} 个资源</span></div><div class="res-grid">${items.map(r => {
        const used = resourceUsage[r.id] || 0;
        return `<article class="res-card">
          <div class="res-top"><span class="platform ${r.platform}">${esc(platformLabel(r.platform))}</span><span class="res-meta">${esc(r.meta || r.author || '')}</span></div>
          <h3 class="res-title">${esc(r.title)}</h3>
          <p class="res-desc">${esc(r.desc)}</p>
          <div class="res-foot"><span class="res-used">被 ${used} 个技能引用</span><a class="res-open" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" data-res-title="${esc(r.title)}">打开资源 ↗</a></div>
        </article>`;
      }).join('')}</div></section>`;
    });
    if (!html) html = `<div class="empty-state">没有匹配的资源。<br>试试清空搜索，或者切换到「全部」平台。</div>`;
    wrap.innerHTML = html;
    const result = document.getElementById('libResultCount');
    if (result) result.innerHTML = `找到 <b>${filtered.length}</b> 个资源`;
  }
  function renderLibrary() {
    const counts = { all: resources.length, bilibili: resources.filter(r => r.platform === 'bilibili').length, github: resources.filter(r => r.platform === 'github').length, doc: resources.filter(r => r.platform === 'doc').length };
    return `<section class="view" id="view-library">
      <div class="page-head">
        <span class="kicker">Source Library</span>
        <h1>资源库</h1>
        <p>这里只收录<strong>已核验可访问</strong>的一手资源：B 站视频、GitHub 仓库、官方文档与论文。它们同样已归档到知识库《Agent 技能书数据源》——网页离线时也能按清单查。</p>
        <div class="page-meta"><span>共 <b>${resources.length}</b> 个资源</span><span>24 个视频 · 60 个仓库 · 10 篇文档</span><span>链接核验：${esc(meta.verifiedAt)}</span></div>
      </div>
      <div class="lib-toolbar">
        <div class="filter-row" role="group" aria-label="按平台筛选"><span class="filter-label">平台</span>${Object.keys(PLATFORM_NAMES).map(p => `<button type="button" class="chip ${state.lib.platform === p ? 'active' : ''}" data-lib-platform="${p}">${esc(PLATFORM_NAMES[p])}<span class="chip-count">${counts[p]}</span></button>`).join('')}</div>
        <div class="filter-row"><div class="search-box"><input id="libSearch" type="search" placeholder="搜索标题、作者或简介…" value="${esc(state.lib.q)}" aria-label="搜索资源" autocomplete="off"></div><span class="result-line" id="libResultCount"></span></div>
      </div>
      <div id="libList"></div>
    </section>`;
  }

  // ---------- render orchestration ----------
  function updateTabs() {
    document.querySelectorAll('.tab').forEach(b => {
      const active = b.dataset.tab === state.tab;
      b.classList.toggle('active', active);
      b.setAttribute('aria-current', active ? 'page' : 'false');
    });
  }
  function renderCurrent() {
    const root = document.getElementById('viewRoot');
    if (!root) return;
    let html = '';
    if (state.tab === 'overview') html = renderOverview();
    else if (state.tab === 'map') html = renderMap();
    else if (state.tab === 'tree') html = renderTree();
    else if (state.tab === 'path') html = renderPath();
    else if (state.tab === 'lab') html = renderLab();
    else if (state.tab === 'library') html = renderLibrary();
    else html = renderOutputs();
    root.innerHTML = html;
    updateTabs();
    updateTabCount();
    if (state.tab === 'map') requestAnimationFrame(() => { drawRadar(); });
    if (state.tab === 'overview' || state.tab === 'tree') requestAnimationFrame(centerCapTrees);
    if (state.tab === 'library') {
      renderLibraryList();
      const inp = document.getElementById('libSearch');
      if (inp && state.lib.q) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    }
    if (state.tab === 'outputs') {
      renderOutputsList();
      const inp = document.getElementById('outputSearch');
      if (inp && state.outputsFilter.q) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    }
  }
  function switchTab(tab, opts) {
    if (!TABS.includes(tab)) tab = 'overview';
    state.tab = tab;
    try { history.replaceState(null, '', '#' + tab); } catch (e) { /* file:// may restrict history; ignore */ }
    renderCurrent();
    if (!(opts && opts.keepScroll)) window.scrollTo(0, 0);
  }

  // ---------- export / import ----------
  function download(filename, text, type) {
    const blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1800);
  }
  function dateStamp() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
  }
  function exportJSON() {
    const g = globalStats();
    const payload = {
      app: 'Agent 技能书', version: meta.version, exportedAt: new Date().toISOString(),
      summary: { lit: g.lit, totalLights: g.max, mastered: g.mastered, skills: g.skills, projectTasksDone: g.pDone, projectTasksTotal: g.pTotal, outputs: state.outputs.length },
      lights: state.lights, projectTasks: state.projectTasks, outputs: state.outputs,
    };
    download(`Agent技能书-进度-${dateStamp()}.json`, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
    toast('已导出进度 JSON');
  }
  function buildReport() {
    const g = globalStats();
    const now = new Date();
    const lines = [];
    lines.push('# Agent 技能书 · 学习进度报告');
    lines.push('');
    lines.push(`> 导出时间：${now.toLocaleString('zh-CN', { hour12: false })}`);
    lines.push('');
    lines.push(`- 已点亮：**${g.lit} / ${g.max}** 盏灯（${Math.round(g.lit / g.max * 100)}%）`);
    lines.push(`- 已掌握：**${g.mastered} / ${g.skills}** 项技能（四维全亮）`);
    lines.push(`- 实战任务：**${g.pDone} / ${g.pTotal}** 项完成`);
    lines.push(`- 产出记录：**${state.outputs.length}** 条`);
    lines.push(`- 页面版本：v${meta.version} · 数据源核验 ${meta.verifiedAt}`);
    lines.push('');
    lines.push('## 一、领域进度');
    lines.push('');
    lines.push('| 领域 | 点亮 / 满分 | 已掌握 / 技能数 | 点亮率 |');
    lines.push('| --- | --- | --- | --- |');
    domains.forEach(d => {
      const st = domainStats(d.id);
      lines.push(`| ${d.num} ${d.title} | ${st.lit} / ${st.max} | ${st.mastered} / ${st.count} | ${st.max ? Math.round(st.lit / st.max * 100) : 0}% |`);
    });
    lines.push('');
    lines.push('## 二、技能明细');
    lines.push('');
    domains.forEach(d => {
      const list = skills.filter(s => s.domain === d.id);
      lines.push(`### ${d.num} ${d.title}`);
      lines.push('');
      list.forEach(s => {
        const l = lightsOf(s.id);
        const flag = dims.map((dim, i) => `${dim.label}${(l >> i) & 1 ? '✅' : '⬜'}`).join(' ');
        lines.push(`- **${s.title}**（${kinds[s.kind].label} · ${s.level}） ${flag}${l === 15 ? ' · **已掌握**' : ''}`);
      });
      lines.push('');
    });
    lines.push('## 三、实战项目');
    lines.push('');
    projects.forEach(p => {
      const st = projectStats(p);
      const arr = state.projectTasks[p.id] || [];
      lines.push(`### ${p.num} ${p.title}（${st.done}/${st.total}）`);
      lines.push('');
      lines.push(`${p.tagline}。${p.summary}`);
      lines.push('');
      p.tasks.forEach((t, i) => lines.push(`- [${arr[i] ? 'x' : ' '}] ${t}`));
      lines.push('');
      lines.push(`交付物：${p.deliverables.join('；')}`);
      lines.push('');
    });
    lines.push('## 四、产出记录');
    lines.push('');
    if (state.outputs.length) {
      lines.push('| 日期 | 类型 | 标题 | 关联技能 | 链接 | 备注 |');
      lines.push('| --- | --- | --- | --- | --- | --- |');
      allOutputsSorted().forEach(o => {
        const s = byId[o.skillId];
        const d = s ? domainById[s.domain] : null;
        const cell = v => String(v || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
        lines.push(`| ${cell(o.date)} | ${cell(o.type)} | ${cell(o.title)} | ${cell(s ? (d ? 'M' + d.num + ' ' + d.title + ' / ' : '') + s.title : o.skillId)} | ${cell(o.url)} | ${cell(o.note)} |`);
      });
    } else {
      lines.push('暂无产出记录。');
    }
    lines.push('');
    lines.push('## 五、资源与归档');
    lines.push('');
    lines.push(`本技能书共有 ${resources.length} 个已核验资源（24 个 B 站视频、60 个 GitHub 仓库、10 个官方文档 / 论文）。完整清单已归档到知识库《Agent 技能书数据源.md》，可在文库中检索。`);
    lines.push('');
    lines.push('---');
    lines.push('*由「Agent 技能书」单文件页面生成；点亮、项目任务与产出记录会自动写入本地知识库，仅保存在本机，不上传云端。*');
    return lines.join('\n');
  }
  function exportReport() {
    download(`Agent技能书-学习报告-${dateStamp()}.md`, buildReport(), 'text/markdown;charset=utf-8');
    toast('已导出 Markdown 学习报告');
  }
  function handleImportFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const obj = JSON.parse(String(reader.result || ''));
        if (!obj || typeof obj !== 'object') throw new Error('文件格式不正确');
        const hasLights = obj.lights && typeof obj.lights === 'object';
        const hasOutputs = Array.isArray(obj.outputs);
        if (!hasLights && !hasOutputs && !obj.projectTasks) throw new Error('缺少 lights / outputs / projectTasks 字段');
        const newLights = normalizeLights(obj.lights);
        const newOutputs = normalizeOutputs(obj.outputs);
        const newTasks = normalizeTasks(obj.projectTasks);
        const rawLightsCount = obj.lights && typeof obj.lights === 'object' ? Object.keys(obj.lights).length : 0;
        const invalidCount = Math.max(0, rawLightsCount - Object.keys(newLights).length);
        if (rawLightsCount > 0 && Object.keys(newLights).length === 0 && !hasOutputs) throw new Error('没有任何可识别的技能进度');
        const msg = `导入将覆盖当前进度：识别 ${Object.keys(newLights).length} 条技能进度、${newOutputs.length} 条产出记录${invalidCount ? `，忽略 ${invalidCount} 条无效技能数据` : ''}。继续吗？`;
        if (!window.confirm(msg)) return;
        state.lights = newLights;
        state.projectTasks = newTasks;
        state.outputs = newOutputs;
        state.outputsFilter = { type: 'all', q: '' };
        state.outputSkillDraft = '';
        openDetails.clear();
        save();
        renderCurrent();
        toast('进度与产出记录已导入');
      } catch (err) {
        toast('导入失败：' + (err && err.message ? err.message : '文件格式不正确'));
      }
    };
    reader.readAsText(file);
  }
  function resetAll() {
    if (!window.confirm('确定要清空所有已点亮的灯、项目勾选和产出记录吗？此操作不可恢复（建议先导出 JSON 备份）。')) return;
    state.lights = {};
    state.projectTasks = normalizeTasks({});
    state.outputs = [];
    state.outputsFilter = { type: 'all', q: '' };
    state.outputSkillDraft = '';
    openDetails.clear();
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
    save();
    renderCurrent();
    toast(kbOnline ? '已重置所有进度与产出记录' : '已重置所有进度与产出记录，恢复连接后同步至知识库');
  }

  // ---------- events ----------
  function jumpToSkill(id) {
    if (!byId[id]) return;
    state.filters.domain = byId[id].domain;
    state.filters.kind = 'all';
    state.filters.status = 'all';
    state.filters.q = '';
    state.tab = 'tree';
    try { history.replaceState(null, '', '#tree'); } catch (e) { /* ignore */ }
    renderCurrent();
    requestAnimationFrame(() => {
      const el = document.getElementById('skill-' + id);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.style.boxShadow = '0 0 0 3px rgba(182,78,42,.38)';
        setTimeout(() => { el.style.boxShadow = ''; }, 1800);
      }
    });
  }
  function jumpToProject(id) {
    if (!projectById[id]) return;
    state.tab = 'lab';
    try { history.replaceState(null, '', '#lab'); } catch (e) { /* ignore */ }
    renderCurrent();
    requestAnimationFrame(() => {
      const el = document.getElementById('project-' + id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }
  function jumpToPhase(id) {
    if (!phaseById[id]) return;
    state.tab = 'path';
    try { history.replaceState(null, '', '#path'); } catch (e) { /* ignore */ }
    renderCurrent();
    requestAnimationFrame(() => {
      const el = document.getElementById('phase-' + id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  document.addEventListener('click', e => {
    const target = e.target;
    if (!(target instanceof Element)) return;
    const externalLink = target.closest('a[href]');
    if (externalLink && EMBEDDED && /^https?:/i.test(externalLink.href)) {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      openLinkModal(externalLink);
      return;
    }
    const tabBtn = target.closest('[data-tab]');
    if (tabBtn) { switchTab(tabBtn.dataset.tab); return; }
    const outputAdd = target.closest('[data-output-add]');
    if (outputAdd) { openOutputForm(outputAdd.dataset.outputAdd); return; }
    const outputSubmit = target.closest('[data-output-submit]');
    if (outputSubmit) {
      const form = document.getElementById('outputForm');
      if (form) addOutput(form);
      return;
    }
    const outputSkill = target.closest('[data-output-skill]');
    if (outputSkill) { jumpToSkill(outputSkill.dataset.outputSkill); return; }
    const outputDel = target.closest('[data-output-del]');
    if (outputDel) { deleteOutput(outputDel.dataset.outputDel); return; }
    const outputType = target.closest('[data-output-type]');
    if (outputType) {
      state.outputsFilter.type = outputType.dataset.outputType;
      document.querySelectorAll('[data-output-type]').forEach(b => b.classList.toggle('active', b.dataset.outputType === state.outputsFilter.type));
      renderOutputsList();
      return;
    }
    const lightBtn = target.closest('[data-skill][data-dim]');
    if (lightBtn) { toggleLight(lightBtn.dataset.skill, Number(lightBtn.dataset.dim)); return; }
    const skillJump = target.closest('[data-skill-jump]');
    if (skillJump) { jumpToSkill(skillJump.dataset.skillJump); return; }
    const projJump = target.closest('[data-project-jump]');
    if (projJump) { jumpToProject(projJump.dataset.projectJump); return; }
    const phaseJump = target.closest('[data-phase-jump]');
    if (phaseJump) { jumpToPhase(phaseJump.dataset.phaseJump); return; }
    const domJump = target.closest('[data-domain-jump]');
    if (domJump) {
      const d = domJump.dataset.domainJump;
      state.filters = { domain: d, kind: 'all', status: 'all', q: '' };
      switchTab('tree', { keepScroll: true });
      requestAnimationFrame(() => {
        const group = document.querySelector(`[data-domain-group="${d}"]`);
        if (group) group.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      return;
    }
    const filterDomain = target.closest('[data-filter-domain]');
    if (filterDomain) { state.filters.domain = filterDomain.dataset.filterDomain; applyTreeFilters(); return; }
    const filterKind = target.closest('[data-filter-kind]');
    if (filterKind) { state.filters.kind = filterKind.dataset.filterKind; applyTreeFilters(); return; }
    const filterStatus = target.closest('[data-filter-status]');
    if (filterStatus) { state.filters.status = filterStatus.dataset.filterStatus; applyTreeFilters(); return; }
    const libPlat = target.closest('[data-lib-platform]');
    if (libPlat) {
      state.lib.platform = libPlat.dataset.libPlatform;
      document.querySelectorAll('[data-lib-platform]').forEach(b => b.classList.toggle('active', b.dataset.libPlatform === state.lib.platform));
      renderLibraryList();
      return;
    }
    const actionBtn = target.closest('[data-action]');
    if (actionBtn) {
      const act = actionBtn.dataset.action;
      if (act === 'export-json') exportJSON();
      else if (act === 'export-md') exportReport();
      else if (act === 'import') { const f = document.getElementById('importFile'); if (f) { f.value = ''; f.click(); } }
      else if (act === 'reset') resetAll();
      else if (act === 'expand-all') { document.querySelectorAll('#treeList details.skill-detail').forEach(d => { d.open = true; openDetails.add(d.dataset.detail); }); }
      else if (act === 'collapse-all') { document.querySelectorAll('#treeList details.skill-detail').forEach(d => { d.open = false; openDetails.delete(d.dataset.detail); }); }
      else if (act === 'clear-tree-filters') { state.filters = { domain: 'all', kind: 'all', status: 'all', q: '' }; renderCurrent(); }
    }
  });

  document.addEventListener('input', e => {
    const target = e.target;
    if (target.id === 'treeSearch') { state.filters.q = target.value; applyTreeFilters(); }
    else if (target.id === 'libSearch') { state.lib.q = target.value; renderLibraryList(); }
    else if (target.id === 'outputSearch') { state.outputsFilter.q = target.value; renderOutputsList(); }
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const target = e.target;
    if (!(target instanceof Element)) return;
    if (target.matches('#outputForm input')) {
      e.preventDefault();
      const form = document.getElementById('outputForm');
      if (form) addOutput(form);
    }
  });

  document.addEventListener('submit', e => {
    const target = e.target;
    if (target && target.id === 'outputForm') {
      e.preventDefault();
      addOutput(target);
    }
  });

  document.addEventListener('change', e => {
    const target = e.target;
    if (target.matches && target.matches('[data-proj-task]')) {
      const [pid, idxStr] = target.dataset.projTask.split(':');
      const idx = Number(idxStr);
      if (!state.projectTasks[pid]) state.projectTasks[pid] = new Array(projectById[pid].tasks.length).fill(false);
      state.projectTasks[pid][idx] = target.checked;
      save();
      const card = document.getElementById('project-' + pid);
      if (card) {
        const st = projectStats(projectById[pid]);
        const pct = st.total ? Math.round(st.done / st.total * 100) : 0;
        const bar = card.querySelector('.pc-progress .bar i');
        const label = card.querySelector('.pc-progress span');
        const meta = card.querySelector('.pc-meta');
        if (bar) bar.style.width = pct + '%';
        if (label) label.textContent = pct + '%';
        if (meta) {
          const spans = meta.querySelectorAll('span');
          if (spans[1]) spans[1].innerHTML = `验收任务 <b>${st.done}/${st.total}</b>`;
        }
      }
      const countEl = document.getElementById('labTaskCount');
      if (countEl) { const g = globalStats(); countEl.textContent = g.pDone; }
      return;
    }
    if (target.id === 'importFile') {
      handleImportFile(target.files && target.files[0]);
    }
  });

  document.addEventListener('toggle', e => {
    const t = e.target;
    if (t && t.matches && t.matches('details.skill-detail')) {
      if (t.open) openDetails.add(t.dataset.detail); else openDetails.delete(t.dataset.detail);
    }
  }, true);

  window.addEventListener('resize', () => {
    if (state.tab === 'map') drawRadar();
    if (state.tab === 'overview' || state.tab === 'tree') centerCapTrees();
  });
  window.addEventListener('hashchange', () => {
    const h = (location.hash || '').replace(/^#/, '');
    if (TABS.includes(h) && state.tab !== h) {
      state.tab = h;
      renderCurrent();
      window.scrollTo(0, 0);
    }
  });

  // ---------- init ----------
  load();
  state.projectTasks = normalizeTasks(state.projectTasks);
  updateRuntimeNotices();
  const lmCopy = document.getElementById('lmCopy');
  if (lmCopy) lmCopy.addEventListener('click', () => {
    const input = document.getElementById('lmUrl');
    if (!input) return;
    input.focus();
    input.select();
    copyToClipboard(input.value, input).then(ok => {
      lmCopy.textContent = ok ? '已复制 ✓' : '再试一次复制';
      toast(ok ? '链接已复制，去浏览器粘贴打开' : '请按 Ctrl+C 复制链接');
    });
  });
  document.querySelectorAll('[data-link-close]').forEach(el => el.addEventListener('click', closeLinkModal));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLinkModal(); });
  const hash = (location.hash || '').replace(/^#/, '');
  if (TABS.includes(hash)) state.tab = hash;
  window.addEventListener('beforeunload', e => {
    if (kbDirty && !kbOnline && !storageOK) { e.preventDefault(); e.returnValue = ''; }
  });
  renderCurrent();
  initKB();
})();
