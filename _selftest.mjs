import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require2 = createRequire(path.join(process.env.REACT_DIR, 'noop.js'))
const React = require2('react')
const { renderToString } = require2('react-dom/server')

globalThis.document = {
  getElementById: () => null, querySelector: () => null,
  createElement: () => ({ style: {}, textContent: '', appendChild() {}, remove() {}, childNodes: [] }),
  head: { appendChild() {} }, body: { appendChild() {}, removeChild() {} },
  execCommand: () => true,
}
const store = {}
globalThis.window = {
  localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v } },
  setTimeout: () => 0, clearTimeout() {}, open() {},
  __ModuleLoader__: { load(s) { globalThis.__cap = s } },
}
Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true })

const MONTH = {
  month: '2026-11', file: 'D:\\v\\x.md', exists: true, created: false, vault: 'D:\\v',
  daily: {
    '11-17': { type: '工作日', total: 6, done: 5, carry: 1, summary: '', review: '' },
    '11-18': { type: '工作日', total: 5, done: 0, carry: 5, summary: '', review: '' },
  },
  tasks: {
    '11-17': [{ title: '年度复盘材料的整理', tag: '临时', id: 'a' }],
    '11-18': [{ title: '项目材料预审skill封装', tag: '临时', id: 'b' }],
  },
  deferred: [{ date: '11-17', daysLate: 1, task: { title: '年度复盘材料的整理', tag: '临时', id: 'a' } }],
}
globalThis.fetch = async (u) => ({
  ok: true, status: 200,
  json: async () => (String(u).includes('/year')
    ? { ok: true, year: 2026, months: { '2026-11': MONTH.daily } }
    : { ok: true, vault: 'D:\\v', data: MONTH }),
})

const code = fs.readFileSync(process.env.C, 'utf8')
const patched = code.replace(
  "return { apply, inject: ['slots', 'locale', 'layout'] }",
  'globalThis.__WB = { DayColumnInner, NotePanel, DeferredPanel, CalendarCard, TimelineCard, HeatmapCard, LinksPanel, SourceBar };' +
  "return { apply, inject: ['slots', 'locale', 'layout'] }",
)
if (patched === code) { console.log('导出钩子未注入'); process.exit(1) }

new Function('window', 'document', 'navigator', 'fetch', 'console', patched)(
  globalThis.window, globalThis.document, globalThis.navigator, globalThis.fetch, console,
)
const mod = globalThis.__cap.factory((n) => (n === 'react' ? React : {}))
mod.apply({
  effect: (fn) => fn(),
  slots: { inject: (n, fn) => fn(), register: () => () => {} },
  locale: { register: () => {}, bind: () => (k) => k },
  layout: {},
})

const C = globalThis.__WB
const t = (k) => k

const noop = () => {}
const cases = [
  ['NotePanel（有内容）', C.NotePanel, { t, date: '11-18', summary: '写的内容', review: '复盘内容', busy: false, isToday: true, onSave: noop }],
  ['NotePanel（空白）', C.NotePanel, { t, date: '11-18', summary: '', review: '', busy: false, isToday: true, onSave: noop }],
  ['NotePanel（非今日）', C.NotePanel, { t, date: '11-17', summary: '', review: '', busy: false, isToday: false, onSave: noop }],
  ['NotePanel（保存中）', C.NotePanel, { t, date: '11-18', summary: 'a', review: 'b', busy: true, isToday: true, onSave: noop }],
  ['DeferredPanel（有延期）', C.DeferredPanel, { t, items: MONTH.deferred, busy: false, onToggle: noop }],
  ['DeferredPanel（空）', C.DeferredPanel, { t, items: [], busy: false, onToggle: noop }],
  ['DayColumnInner', C.DayColumnInner, {
    t, dayLabel: '2026 年 11 月 18 日 · 周三', dayType: '工作日',
    tasks: MONTH.tasks['11-18'], isToday: true, busy: false,
    onAdd: noop, onToggle: noop, onDelete: noop, notice: '',
  }],
  ['DayColumnInner（空）', C.DayColumnInner, {
    t, dayLabel: '2026 年 12 月 1 日 · 周二', dayType: '工作日',
    tasks: [], isToday: false, busy: false, onAdd: noop, onToggle: noop, onDelete: noop, notice: '',
  }],
  ['CalendarCard', C.CalendarCard, { t, month: '2026-11', daily: MONTH.daily, selected: '11-18', onSelect: noop, onShift: noop, onToday: noop }],
  ['TimelineCard', C.TimelineCard, { t, month: '2026-11', daily: MONTH.daily, onShift: noop, onReset: noop }],
  ['HeatmapCard（月）', C.HeatmapCard, { t, year: 2026, month: '2026-11', mode: 'month', cache: { data: { 2026: { '2026-11': MONTH.daily } }, loading: {} }, onModeChange: noop, onPick: noop }],
  ['HeatmapCard（年）', C.HeatmapCard, { t, year: 2026, month: '2026-11', mode: 'year', cache: { data: { 2026: { '2026-11': MONTH.daily } }, loading: {} }, onModeChange: noop, onPick: noop }],
  ['LinksPanel（空）', C.LinksPanel, { t, links: [], reminders: {}, onAdd: noop, onRemove: noop, onToggle: noop }],
  ['LinksPanel（3 条）', C.LinksPanel, {
    t,
    links: [
      { title: '知识库', url: 'https://obsidian.md' },
      { title: '飞书', url: 'https://feishu.cn' },
      { title: 'GitHub', url: 'https://github.com' },
    ],
    reminders: { 'https://obsidian.md': true }, onAdd: noop, onRemove: noop, onToggle: noop,
  }],
  ['SourceBar', C.SourceBar, { t, file: MONTH.file, month: '2026-11', created: false, exists: true, vault: 'D:\\v', onCopy: noop }],
]

let fail = 0
console.log('=== 子组件渲染 ===')
for (const [label, Comp, props] of cases) {
  if (typeof Comp !== 'function') { console.log('  ✗', label, '(未导出)'); fail++; continue }
  try {
    const html = renderToString(React.createElement(Comp, props))
    console.log('  ✓', label.padEnd(22), html.length, 'chars')
  } catch (e) {
    fail++
    console.log('  ✗', label, '→', e.message)
  }
}
console.log('\n结果:', fail === 0 ? '全部通过（' + cases.length + ' 项）' : fail + ' 个失败')
process.exit(fail ? 1 : 0)
