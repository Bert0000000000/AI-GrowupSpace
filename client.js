/**
 * Personal workbench · browser half（v2：三区布局 + 常去链接 + 提醒）
 *
 * 数据来源只有一个：知识库里的月度记录 Markdown（经 Host 半区读取）。
 * 本模块只负责展示，不写知识库。
 *
 * 三区：左侧今日计划 / 已完成；右上月历；右下完成度时间轴（可切月）。
 * 顶部：常去链接（文档链接），带提醒角标。
 */
window.__ModuleLoader__.load({
  id: '@dsh-local/view-16cfd179-f829-4cca-ad87-5010b90801f8',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const PANEL_ID = 'personal-workbench'
    const NS = 'personalWorkbench'
    const STYLE_ID = 'dsh-personal-workbench-style'
    const API = 'personal-workbench/api'
    const NOTICE_MS = 2600
    const MIN_MONTH = '2026-01'
    const MAX_MONTH = '2027-12'

    const DOW = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

    /* 法定节假日与调休补班：与 4-系统舱/数据/<年份> 法定节假日与调休.md 同步 */
    const HOLIDAYS = {
      '2026-01-01': '元旦', '2026-01-02': '元旦', '2026-01-03': '元旦',
      '2026-02-15': '春节', '2026-02-16': '除夕', '2026-02-17': '春节', '2026-02-18': '春节',
      '2026-02-19': '春节', '2026-02-20': '春节', '2026-02-21': '春节', '2026-02-22': '春节', '2026-02-23': '春节',
      '2026-04-04': '清明', '2026-04-05': '清明', '2026-04-06': '清明',
      '2026-05-01': '劳动', '2026-05-02': '劳动', '2026-05-03': '劳动', '2026-05-04': '劳动', '2026-05-05': '劳动',
      '2026-06-19': '端午', '2026-06-20': '端午', '2026-06-21': '端午',
      '2026-09-25': '中秋', '2026-09-26': '中秋', '2026-09-27': '中秋',
      '2026-10-01': '国庆', '2026-10-02': '国庆', '2026-10-03': '国庆', '2026-10-04': '国庆',
      '2026-10-05': '国庆', '2026-10-06': '国庆', '2026-10-07': '国庆',
      '2027-01-01': '元旦', '2027-01-02': '元旦', '2027-01-03': '元旦',
      '2027-02-05': '春节', '2027-02-06': '春节', '2027-02-07': '春节', '2027-02-08': '春节',
      '2027-02-09': '春节', '2027-02-10': '春节', '2027-02-11': '春节', '2027-02-12': '春节', '2027-02-13': '春节',
      '2027-04-03': '清明', '2027-04-04': '清明', '2027-04-05': '清明',
      '2027-05-01': '劳动', '2027-05-02': '劳动', '2027-05-03': '劳动', '2027-05-04': '劳动', '2027-05-05': '劳动',
      '2027-06-09': '端午',
      '2027-09-15': '中秋',
      '2027-10-01': '国庆', '2027-10-02': '国庆', '2027-10-03': '国庆', '2027-10-04': '国庆',
      '2027-10-05': '国庆', '2027-10-06': '国庆', '2027-10-07': '国庆',
    }
    const MAKEUP = [
      '2026-01-04', '2026-02-14', '2026-02-28', '2026-05-09', '2026-09-20', '2026-10-10',
      '2027-01-31', '2027-02-14', '2027-05-08', '2027-09-26', '2027-10-09',
    ]

    /* ------------------------------- 文案 -------------------------------- */

    const zh = {
      panel: '个人工作台',
      pageTitle: '个人工作台',
      pageIntro: '知识库是唯一数据源 · 每次打开重新读取',
      back: '返回对话',
      refresh: '刷新',
      copyTasks: '复制任务明细',
      addTaskPlaceholder: '记一件事，回车保存到知识库',
      taskAdded: '已写入知识库',
      taskToggled: '状态已写入知识库',
      taskDeleted: '已从知识库删除',
      taskFailed: '写入失败：{msg}',
      deleting: '删除',
      heatDays: '有记录',
      heatTasks: '任务',
      heatHint: '悬停看当天详情，点格子跳到那个月',
      heatLess: '少',
      heatMore: '多',
      viewMonth: '月度',
      viewYear: '年度',
      viewToggleLabel: '视图',
      yearTitle: '年度总览',
      yearHint: '点任意格子跳到那个月',
      yearLoggedDays: '有记录天数',
      yearWorkdays: '工作日',
      yearCoverage: '覆盖率',
      yearTasks: '任务完成',
      yearRate: '年度完成率',
      yearBestMonth: '最佳月份',
      yearStreak: '最长连续记录',
      yearUnitDay: '天',
      yearUnitMonth: '月',
      yearNoData: '这一年还没有记录',
      deferredTitle: '延期未完成',
      deferredEmpty: '没有延期的任务，节奏很好',
      deferredMeta: '{n} 项 · 最早 {d} 天前',
      deferredDays: '迟 {d} 天',
      deferredFrom: '登记于 {date}',
      deferredDone: '标记完成',
      noteTitle: '今日复盘总结',
      noteSummary: '总结',
      noteReview: '复盘',
      noteSummaryHint: '今天做了什么、推进到哪一步',
      noteReviewHint: '哪里没做好、明天怎么改',
      noteSave: '保存',
      noteSaved: '已写入知识库',
      noteClear: '清空',
      noteEmpty: '还没写。总结记做了什么，复盘记哪里没做好。',
      noteNotToday: '这是 {date} 的记录，只能写今天的总结',
      noteAutoTip: '写完后点保存，内容会写进当月记录文件的当日章节',
      copied: '已复制，粘回当月记录文件的「任务明细」表',
      copyFailed: '复制失败，请手动选择复制',
      linksTitle: '常去链接',
      addLink: '添加链接',
      linkTitlePlaceholder: '标题（留空用域名）',
      linkUrlPlaceholder: '网址',
      add: '添加',
      remove: '删除',
      linksEmpty: '还没有链接。文档链接放这里，点击直接打开。',
      reminderOn: '提醒',
      reminderToggle: '切换链接提醒',
      cancel: '取消',
      planTitle: '今日计划',
      doneTitle: '已完成',
      planEmpty: '今天的任务都收口了',
      doneEmpty: '还没有完成的任务',
      noTasks: '今天还没有登记任务。在知识库里加一行任务明细即可。',
      unrecorded: '未记录',
      dayMeta: '今日登记 {total} 件',
      dayDone: '已完成 {done} / {total} · {pct}%',
      calendarTitle: '日历',
      timelineTitle: '完成度时间轴',
      monthDone: '本月完成度',
      monthLogged: '已记录工作日',
      frac: '{done} / {total} 件任务',
      noRecord: '本月暂无记录',
      sumFrac: '累计 完成 / 登记',
      sumDays: '已记录工作日',
      sumPool: '未完成结转',
      weekTag: '第 {n} 周',
      weekWorkdays: '工作日 {n}',
      weekLogged: '已记录 {n}/{m}',
      noData: '无记录',
      warnNoRecord: '这个月还没有任何记录。在知识库里补一条任务明细，时间轴才会长出来。',
      warnCoverage: '只有 {logged} 个工作日有记录（共 {total} 个），这个完成率的支撑不足，仅供参考。',
      warnCarry: '结转占到登记量 {pct}%，计划很可能定得太满。',
      loadFailed: '读取失败：{msg}',
      loading: '读取中…',
      today: '今',
      legendWork: '工作日',
      legendWeekend: '周末',
      legendHoliday: '法定节假日',
      legendMakeup: '调休上班',
      legendToday: '今天',
      legendRatio: '格内：完成 / 登记',
      vaultLabel: '数据源',
      createHint: '当月记录文件不存在，已按模板新建：{file}',
      sourceTitle: '数据来源',
      sourceNote: '本页面只读。改内容请在 Obsidian 打开这篇文件，回来点刷新。',
      sourceMissing: '当月记录文件不存在',
      sourceCreated: '已按模板新建',
      sourceOpen: '打开文件',
      sourceCopy: '复制路径',
      sourceCopied: '路径已复制',
      sourceReadonly: '只读',
    }

    const en = {
      panel: 'Workbench',
      pageTitle: 'Personal workbench',
      pageIntro: 'The vault is the only data source · re-read on every open',
      back: 'Back to conversation',
      refresh: 'Refresh',
      copyTasks: 'Copy task rows',
      addTaskPlaceholder: 'Add a task, Enter writes to the vault',
      taskAdded: 'Written to the vault',
      taskToggled: 'Status written to the vault',
      taskDeleted: 'Deleted from the vault',
      taskFailed: 'Write failed: {msg}',
      deleting: 'Delete',
      heatDays: 'logged',
      heatTasks: 'tasks',
      heatHint: 'Hover a cell for detail, click to jump to that month',
      heatLess: 'Less',
      heatMore: 'More',
      viewMonth: 'Month',
      viewYear: 'Year',
      viewToggleLabel: 'View',
      yearTitle: 'Year in review',
      yearHint: 'Click any cell to jump to that month',
      yearLoggedDays: 'Days logged',
      yearWorkdays: 'Workdays',
      yearCoverage: 'Coverage',
      yearTasks: 'Tasks done',
      yearRate: 'Yearly rate',
      yearBestMonth: 'Best month',
      yearStreak: 'Longest streak',
      yearUnitDay: 'days',
      yearUnitMonth: 'mo',
      yearNoData: 'No records for this year yet',
      deferredTitle: 'Overdue',
      deferredEmpty: 'Nothing overdue — well paced',
      deferredMeta: '{n} tasks · oldest {d} days',
      deferredDays: '{d}d late',
      deferredFrom: 'logged {date}',
      deferredDone: 'Mark done',
      noteTitle: 'Daily reflection',
      noteSummary: 'Summary',
      noteReview: 'Review',
      noteSummaryHint: 'What you did and how far you got',
      noteReviewHint: 'What fell short, what changes tomorrow',
      noteSave: 'Save',
      noteSaved: 'Written to vault',
      noteClear: 'Clear',
      noteEmpty: 'Nothing yet. Summary for what you did, review for what fell short.',
      noteNotToday: 'This is {date}; only today can be written',
      noteAutoTip: 'Saved text goes into that day section of the monthly file',
      copied: 'Copied — paste back into the vault task table',
      copyFailed: 'Copy failed, select manually',
      linksTitle: 'Links',
      addLink: 'Add link',
      linkTitlePlaceholder: 'Title (domain when empty)',
      linkUrlPlaceholder: 'URL',
      add: 'Add',
      remove: 'Remove',
      linksEmpty: 'No links yet. Put document links here.',
      reminderOn: 'Reminder',
      reminderToggle: 'Toggle link reminder',
      cancel: 'Cancel',
      planTitle: 'Today plan',
      doneTitle: 'Done',
      planEmpty: 'Everything closed today',
      doneEmpty: 'Nothing done yet',
      noTasks: 'No tasks logged today. Add a row in the vault.',
      unrecorded: 'No record',
      dayMeta: '{total} logged today',
      dayDone: '{done} / {total} · {pct}%',
      calendarTitle: 'Calendar',
      timelineTitle: 'Completion timeline',
      monthDone: 'Month completion',
      monthLogged: 'Logged workdays',
      frac: '{done} / {total} tasks',
      noRecord: 'No records this month',
      sumFrac: 'Done / logged',
      sumDays: 'Logged workdays',
      sumPool: 'Carried over',
      weekTag: 'Week {n}',
      weekWorkdays: '{n} workdays',
      weekLogged: '{n}/{m} logged',
      noData: 'no data',
      warnNoRecord: 'Nothing logged this month yet.',
      warnCoverage: 'Only {logged} of {total} workdays logged; treat this rate with care.',
      warnCarry: '{pct}% carried over — the plan may be too full.',
      loadFailed: 'Load failed: {msg}',
      loading: 'Loading…',
      today: 'Today',
      legendWork: 'Workday',
      legendWeekend: 'Weekend',
      legendHoliday: 'Holiday',
      legendMakeup: 'Make-up workday',
      legendToday: 'Today',
      legendRatio: 'Cell: done / logged',
      vaultLabel: 'Source',
      createHint: 'Month file was missing and has been created: {file}',
      sourceTitle: 'Data source',
      sourceNote: 'Read-only. Edit the file in Obsidian, then press Refresh.',
      sourceMissing: 'Month file does not exist yet',
      sourceCreated: 'Created from template',
      sourceOpen: 'Open file',
      sourceCopy: 'Copy path',
      sourceCopied: 'Path copied',
      sourceReadonly: 'Read-only',
    }

    /* ------------------------------- 工具 -------------------------------- */

    function pad2(n) {
      return n < 10 ? `0${n}` : `${n}`
    }

    function dateKey(d) {
      return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
    }

    function shortKey(d) {
      return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
    }

    function monthKey(y, m) {
      return `${y}-${pad2(m)}`
    }

    function parseMonth(mk) {
      const [y, m] = mk.split('-')
      return { year: parseInt(y, 10), month: parseInt(m, 10) }
    }

    function daysInMonth(y, m) {
      return new Date(y, m, 0).getDate()
    }

    function shiftMonth(mk, delta) {
      const { year, month } = parseMonth(mk)
      const d = new Date(year, month - 1 + delta, 1)
      return monthKey(d.getFullYear(), d.getMonth() + 1)
    }

    function inRange(mk) {
      return mk >= MIN_MONTH && mk <= MAX_MONTH
    }

    function typeOfDate(d) {
      const k = dateKey(d)
      if (MAKEUP.indexOf(k) >= 0) return '工作日'
      if (HOLIDAYS[k]) return '节假日'
      const w = d.getDay()
      return w === 0 || w === 6 ? '周末' : '工作日'
    }

    function pctOf(a, b) {
      return b > 0 ? Math.round((a / b) * 100) : null
    }

    function messageOf(error) {
      if (!error) return 'unknown'
      if (typeof error === 'string') return error
      return error.message || String(error)
    }

    function format(t, key, vars) {
      let out = t(key)
      if (vars) for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v))
      return out
    }

    function normalizeUrl(raw) {
      const value = String(raw || '').trim()
      if (!value) return ''
      const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`
      try {
        const url = new URL(candidate)
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
        return url.href
      } catch {
        return ''
      }
    }

    function displayUrl(url) {
      try {
        return new URL(url).hostname.replace(/^www\./, '')
      } catch {
        return url
      }
    }

    /* ------------------------------ 取数接口 ------------------------------ */

    async function apiGet(path) {
      const response = await fetch(`${API}${path}`, {
        credentials: 'same-origin',
        headers: { accept: 'application/json' },
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok || !payload || payload.ok !== true) {
        throw new Error((payload && payload.message) || `HTTP ${response.status}`)
      }
      return payload
    }

    async function loadMonth(mk, create) {
      const { year, month } = parseMonth(mk)
      const payload = await apiGet(`/month?year=${year}&month=${month}${create ? '&create=1' : ''}`)
      return payload.data
    }


    /** 读一整年（只读，不建文件），用于年度格子图。 */
    async function loadYear(year) {
      const payload = await apiGet(`/year?year=${year}`)
      return payload.months || {}
    }

    /** 写入某天的总结或复盘。 */
    async function writeNote(month, date, kind, body) {
      const response = await fetch(`${API}/note`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ month, date, kind, body }),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok || !payload || payload.ok !== true) {
        throw new Error((payload && payload.message) || `HTTP ${response.status}`)
      }
      return payload.data
    }

    /** 把一次任务改动写进知识库文件；返回新的月份数据。 */
    async function writeTask(month, task, method) {
      const response = await fetch(`${API}/task`, {
        method: method || 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ month, task }),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok || !payload || payload.ok !== true) {
        throw new Error((payload && payload.message) || `HTTP ${response.status}`)
      }
      return payload.data
    }

    /* ------------------------------ 本地偏好 ------------------------------ */

    const PREF_KEY = 'dsh-personal-workbench:links'

    function loadPrefs() {
      try {
        const raw = window.localStorage.getItem(PREF_KEY)
        if (!raw) return { links: [], reminders: {} }
        const parsed = JSON.parse(raw)
        return {
          links: Array.isArray(parsed.links) ? parsed.links.filter((l) => l && l.url) : [],
          reminders: parsed.reminders && typeof parsed.reminders === 'object' ? parsed.reminders : {},
        }
      } catch {
        return { links: [], reminders: {} }
      }
    }

    function savePrefs(prefs) {
      try {
        window.localStorage.setItem(PREF_KEY, JSON.stringify(prefs))
      } catch {
        /* 存储不可用时静默降级 */
      }
    }

    async function writeClipboard(text) {
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text)
          return true
        }
      } catch {
        /* 退回到 textarea */
      }
      try {
        const area = document.createElement('textarea')
        area.value = text
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        const ok = document.execCommand('copy')
        document.body.removeChild(area)
        return ok
      } catch {
        return false
      }
    }

    /* ------------------------------- 组件 -------------------------------- */

    /** 数据源条：把「这份数据从哪个文件来」摆在明面上，可复制路径、可打开文件。 */
    function SourceBar(props) {
      const { t, file, month, created, exists, onCopy } = props
      const [copied, setCopied] = useState(false)
      if (!file) return null

      // 只显示库内相对路径，前面一长串盘符收到提示里，避免把视线拉跑
      const segments = file.split(/[\\/]/)
      const rel = segments.slice(-4).join('/')
      const status = exists === false ? t('sourceMissing') : created ? t('sourceCreated') : ''

      const copy = useCallback(() => {
        if (onCopy) onCopy(file)
        setCopied(true)
        window.setTimeout(() => setCopied(false), NOTICE_MS)
      }, [file, onCopy])

      const open = useCallback(() => {
        try {
          const href = 'file:///' + file.replace(/\\/g, '/').replace(/^\//, '')
          window.open(href, '_blank', 'noopener,noreferrer')
        } catch {
          if (onCopy) onCopy(file)
        }
      }, [file, onCopy])

      return h('div', { className: 'wb-source', title: file },
        h('span', { className: 'wb-source-icon' }, h('svg', {
          width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true',
        },
        h('path', {
          d: 'M5 4.75h9.5L19 9.25v10.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5.75a1 1 0 0 1 1-1z',
          stroke: 'currentColor', strokeWidth: 1.7,
        }),
        h('path', {
          d: 'M14 4.9v4.6h4.6',
          stroke: 'currentColor', strokeWidth: 1.7, strokeLinejoin: 'round',
        }))),
        h('span', { className: 'wb-source-label' }, t('sourceTitle')),
        h('code', { className: 'wb-source-path' }, rel),
        status ? h('span', { className: 'wb-source-status' }, status) : null,
        h('span', {
          className: 'wb-source-badge',
          title: t('sourceNote'),
        }, t('sourceReadonly')),
        h('span', { className: 'wb-source-note' }, t('sourceNote')),
        h('div', { className: 'wb-source-actions' },
          h('button', {
            className: `wb-btn wb-btn-xs${copied ? ' is-ok' : ''}`,
            type: 'button',
            onClick: copy,
          }, copied ? t('sourceCopied') : t('sourceCopy')),
          h('button', { className: 'wb-btn wb-btn-xs', type: 'button', onClick: open }, t('sourceOpen')),
        ),
      )
    }

    function useLocaleRevision(ctx) {
      const [, bump] = useState(0)
      useEffect(() => {
        let disposed = false
        const subscribe = ctx.locale.subscribe || ctx.locale.onChange
        if (typeof subscribe !== 'function') return undefined
        const off = subscribe(NS, () => {
          if (!disposed) bump((n) => n + 1)
        })
        return () => {
          disposed = true
          if (typeof off === 'function') off()
        }
      }, [ctx])
    }

    /** 链接区：卡片式图表布局。数据存本机偏好，不进知识库。 */
    function LinksPanel(props) {
      const { t, links, reminders, onAdd, onRemove, onToggle } = props
      const [title, setTitle] = useState('')
      const [url, setUrl] = useState('')
      const [adding, setAdding] = useState(false)

      const submit = useCallback(() => {
        const href = normalizeUrl(url)
        if (!href) return
        onAdd(title.trim(), href)
        setTitle('')
        setUrl('')
        setAdding(false)
      }, [title, url, onAdd])

      /* 每条链接一个色阶，让卡片有区分度又不跳出色板 */
      const TINT = ['#C9A227', '#B8933F', '#8C7A4A', '#A08A3C', '#7D6A35', '#C4A94E']

      const card = (link, i) => h('a', {
        className: 'wb-linkcard' + (reminders[link.url] ? ' is-pinned' : ''),
        key: link.url,
        href: link.url,
        target: '_blank',
        rel: 'noopener noreferrer',
        title: link.url,
        style: { '--tint': TINT[i % TINT.length] },
      },
      h('span', { className: 'wb-linkcard-top' },
        h('span', { className: 'wb-linkcard-ico' }, (link.title || displayUrl(link.url)).slice(0, 1).toUpperCase()),
        reminders[link.url] ? h('span', { className: 'wb-linkcard-pin' }, '★') : null,
      ),
      h('span', { className: 'wb-linkcard-name' }, link.title || displayUrl(link.url)),
      h('span', { className: 'wb-linkcard-host' }, displayUrl(link.url)),
      h('span', { className: 'wb-linkcard-actions' },
        h('button', {
          className: 'wb-linkcard-btn',
          type: 'button',
          title: t('reminderToggle'),
          onClick: (ev) => { ev.preventDefault(); ev.stopPropagation(); onToggle(link.url) },
        }, reminders[link.url] ? '★' : '☆'),
        h('button', {
          className: 'wb-linkcard-btn is-danger',
          type: 'button',
          title: t('remove'),
          onClick: (ev) => { ev.preventDefault(); ev.stopPropagation(); onRemove(link.url) },
        }, '×'),
      ))

      return h('section', { className: 'wb-card wb-links-card' },
        h('div', { className: 'wb-card-head' },
          h('div', { className: 'wb-card-title' }, t('linksTitle')),
          h('div', { className: 'wb-links-tools' },
            h('span', { className: 'wb-card-meta' }, links.length + ' 个'),
            h('button', {
              className: 'wb-btn wb-btn-xs',
              type: 'button',
              onClick: () => setAdding((v) => !v),
            }, adding ? t('cancel') : t('addLink')),
          ),
        ),
        adding
          ? h('div', { className: 'wb-links-form' },
            h('input', {
              className: 'wb-input',
              placeholder: t('linkTitlePlaceholder'),
              value: title,
              onChange: (e) => setTitle(e.target.value),
              onKeyDown: (e) => e.key === 'Enter' && submit(),
            }),
            h('input', {
              className: 'wb-input',
              placeholder: t('linkUrlPlaceholder'),
              value: url,
              onChange: (e) => setUrl(e.target.value),
              onKeyDown: (e) => e.key === 'Enter' && submit(),
            }),
            h('button', { className: 'wb-btn wb-btn-sm wb-btn-gold', type: 'button', onClick: submit }, t('add')),
          )
          : null,
        links.length === 0
          ? h('div', { className: 'wb-empty wb-links-empty' }, t('linksEmpty'))
          : h('div', { className: 'wb-links-grid' }, links.map(card)),
      )
    }

    /** 今日复盘总结：写总结与复盘，保存后写进当日章节。 */
    function NotePanel(props) {
      const { t, date, summary, review, busy, isToday, onSave } = props
      const [sum, setSum] = useState(summary || '')
      const [rev, setRev] = useState(review || '')

      /* 切换日期或外部刷新时同步 */
      useEffect(() => { setSum(summary || '') }, [date, summary])
      useEffect(() => { setRev(review || '') }, [date, review])

      const dirty = sum !== (summary || '') || rev !== (review || '')
      const save = () => {
        if (!isToday) return
        onSave(sum, rev)
      }

      return h('section', { className: 'wb-card wb-note' },
        h('div', { className: 'wb-card-head' },
          h('div', { className: 'wb-card-title' }, t('noteTitle')),
          h('div', { className: 'wb-note-actions' },
            dirty ? h('span', { className: 'wb-note-dirty' }, '未保存') : null,
            h('button', {
              className: 'wb-btn wb-btn-sm wb-btn-gold',
              type: 'button',
              disabled: busy || !dirty || !isToday,
              onClick: save,
            }, t('noteSave')),
          ),
        ),
        h('div', { className: 'wb-card-body wb-note-body' },
          !isToday
            ? h('div', { className: 'wb-empty' }, format(t, 'noteNotToday', { date }))
            : h('div', { className: 'wb-note-grid' },
              h('label', { className: 'wb-note-field' },
                h('span', { className: 'wb-note-label' }, t('noteSummary')),
                h('textarea', {
                  className: 'wb-note-input',
                  rows: 4,
                  placeholder: t('noteSummaryHint'),
                  value: sum,
                  disabled: busy,
                  onChange: (e) => setSum(e.target.value),
                  onKeyDown: (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') save() },
                }),
              ),
              h('label', { className: 'wb-note-field' },
                h('span', { className: 'wb-note-label' }, t('noteReview')),
                h('textarea', {
                  className: 'wb-note-input',
                  rows: 4,
                  placeholder: t('noteReviewHint'),
                  value: rev,
                  disabled: busy,
                  onChange: (e) => setRev(e.target.value),
                  onKeyDown: (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') save() },
                }),
              ),
            ),
          h('div', { className: 'wb-note-tip' }, isToday ? t('noteAutoTip') : ''),
        ),
      )
    }

    /** 延期未完成：章节日期早于今天且没做完的任务，单独一块，放在今日计划上方。 */
    function DeferredPanel(props) {
      const { t, items, busy, onToggle } = props
      if (!items || items.length === 0) {
        return h('section', { className: 'wb-card wb-deferred is-empty' },
          h('div', { className: 'wb-card-head' },
            h('div', { className: 'wb-card-title wb-deferred-title' },
              h('span', { className: 'wb-deferred-dot' }), t('deferredTitle')),
            h('div', { className: 'wb-card-meta' }, t('deferredEmpty')),
          ),
        )
      }
      const oldest = items.reduce((m, x) => Math.max(m, x.daysLate), 0)
      return h('section', { className: 'wb-card wb-deferred' },
        h('div', { className: 'wb-card-head' },
          h('div', { className: 'wb-card-title wb-deferred-title' },
            h('span', { className: 'wb-deferred-dot' }), t('deferredTitle')),
          h('div', { className: 'wb-card-meta' },
            format(t, 'deferredMeta', { n: items.length, d: oldest })),
        ),
        h('div', { className: 'wb-card-body' },
          items.map(function (item) {
            const late = item.daysLate
            const tone = late >= 3 ? ' is-late' : ''
            return h('div', { className: 'wb-task wb-task-deferred' + tone, key: item.date + '|' + item.task.title },
              h('button', {
                className: 'wb-tick wb-tick-btn',
                type: 'button',
                title: t('deferredDone'),
                disabled: busy,
                onClick: function () { onToggle(item) },
              }),
              h('div', { className: 'wb-task-main' },
                h('div', { className: 'wb-task-title' }, item.task.title),
                h('div', { className: 'wb-task-sub' },
                  format(t, 'deferredFrom', { date: item.date }),
                  ' · ',
                  h('span', { className: 'wb-deferred-late' }, format(t, 'deferredDays', { d: late })),
                ),
              ),
              item.task.tag ? h('span', { className: 'wb-task-tag' }, item.task.tag) : null,
            )
          }),
        ),
      )
    }

    /** 区一：今日计划与已完成。输入、勾选、删除都直接写知识库。 */
    /** 今日计划与已完成。外层容器已负责列布局，本组件只输出内容。 */
    function DayColumnInner(props) {
      const { t, dayLabel, dayType, tasks, isToday, onAdd, onToggle, onDelete, busy, notice } = props
      const [draft, setDraft] = useState('')
      const total = tasks.length
      const done = tasks.filter((x) => x.done).length
      const pending = tasks.filter((x) => !x.done)
      const finished = tasks.filter((x) => x.done)
      const pct = pctOf(done, total)

      const submit = useCallback(() => {
        const value = draft.trim()
        if (!value) return
        onAdd(value)
        setDraft('')
      }, [draft, onAdd])

      const renderTask = (task, index) =>
        h('div', { className: `wb-task${task.done ? ' is-done' : ''}`, key: task.id || `${task.title}-${index}` },
          h('button', {
            className: 'wb-tick wb-tick-btn',
            type: 'button',
            title: task.done ? '标记为未完成' : '标记为完成',
            disabled: busy,
            onClick: () => onToggle(task),
          }, task.done ? h('svg', {
            width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none',
          }, h('polyline', {
            points: '4,12 10,18 20,6',
            stroke: 'var(--wb-card)', strokeWidth: 2.8, strokeLinecap: 'round', strokeLinejoin: 'round',
          })) : null),
          h('div', { className: 'wb-task-main' },
            h('div', { className: 'wb-task-title' }, task.title),
          ),
          task.tag ? h('span', { className: 'wb-task-tag' }, task.tag) : null,
          h('button', {
            className: 'wb-task-del',
            type: 'button',
            title: t('deleting'),
            disabled: busy,
            onClick: () => onDelete(task),
          }, '×'),
        )

      return h('div', { className: 'wb-day' },
        h('div', { className: 'wb-day-head' },
          h('div', null,
            h('div', { className: 'wb-day-title' }, dayLabel),
            h('div', { className: 'wb-day-sub' },
              `${dayType}${isToday ? ' · 今天' : ''} · ${format(t, 'dayMeta', { total })}`),
          ),
          h('div', { className: `wb-pill${total === 0 ? ' is-muted' : ''}` },
            pct === null ? t('unrecorded') : format(t, 'dayDone', { done, total, pct })),
        ),

        h('section', { className: 'wb-card' },
          h('div', { className: 'wb-card-head' },
            h('div', { className: 'wb-card-title' }, t('planTitle')),
            h('div', { className: 'wb-card-meta' }, `${pending.length}`),
          ),
          h('div', { className: 'wb-card-body' },
            total === 0
              ? h('div', { className: 'wb-empty' }, t('noTasks'))
              : pending.length === 0
                ? h('div', { className: 'wb-empty' }, t('planEmpty'))
                : pending.map(renderTask),
            h('div', { className: 'wb-add-row wb-add-task' },
              h('input', {
                className: 'wb-input',
                placeholder: t('addTaskPlaceholder'),
                value: draft,
                disabled: busy,
                onChange: (e) => setDraft(e.target.value),
                onKeyDown: (e) => e.key === 'Enter' && submit(),
              }),
              h('button', {
                className: 'wb-btn wb-btn-ghost', type: 'button', disabled: busy || !draft.trim(), onClick: submit,
              }, t('add')),
            ),
          ),
        ),

        h('section', { className: 'wb-card' },
          h('div', { className: 'wb-card-head' },
            h('div', { className: 'wb-card-title' }, t('doneTitle')),
            h('div', { className: 'wb-card-meta' }, `${finished.length}`),
          ),
          h('div', { className: 'wb-card-body' },
            finished.length === 0
              ? h('div', { className: 'wb-empty' }, t('doneEmpty'))
              : finished.map(renderTask),
          ),
        ),

        notice ? h('div', { className: 'wb-notice' }, notice) : null,
      )
    }

    /** 区二：月历。 */
    function CalendarCard(props) {
      const { t, month, daily, selected, onSelect, onShift, onToday } = props
      const { year, month: m } = parseMonth(month)
      const first = new Date(year, m - 1, 1)
      const offset = (first.getDay() + 6) % 7
      const dim = daysInMonth(year, m)
      const todayKey = dateKey(new Date())

      const cells = []
      for (let i = 0; i < offset; i += 1) cells.push(h('div', { className: 'wb-cell is-blank', key: `b${i}` }))
      for (let day = 1; day <= dim; day += 1) {
        const d = new Date(year, m - 1, day)
        const key = dateKey(d)
        const kind = typeOfDate(d)
        const rec = daily[shortKey(d)]
        const cls = ['wb-cell']
        if (kind === '周末') cls.push('is-weekend')
        if (kind === '节假日') cls.push('is-holiday')
        if (MAKEUP.indexOf(key) >= 0) cls.push('is-makeup')
        if (key === todayKey) cls.push('is-today')
        if (shortKey(d) === selected) cls.push('is-active')
        const has = rec && rec.total > 0
        cells.push(h('button', {
          className: cls.join(' '),
          key,
          type: 'button',
          onClick: () => onSelect(shortKey(d)),
        },
        h('span', { className: 'wb-cell-num' }, day),
        h('span', { className: 'wb-cell-ratio' },
          has ? `${rec.done}/${rec.total}` : kind === '节假日' ? '假' : ''),
        ))
      }

      return h('section', { className: 'wb-card' },
        h('div', { className: 'wb-card-head' },
          h('div', { className: 'wb-card-title' }, `${year} 年 ${m} 月`),
          h('div', { className: 'wb-toolbar' },
            h('button', { className: 'wb-icon-btn', type: 'button', onClick: () => onShift(-1) }, '‹'),
            h('button', { className: 'wb-icon-btn', type: 'button', onClick: onToday }, t('today')),
            h('button', { className: 'wb-icon-btn', type: 'button', onClick: () => onShift(1) }, '›'),
          ),
        ),
        h('div', { className: 'wb-card-body' },
          h('div', { className: 'wb-cal-grid' },
            ['一', '二', '三', '四', '五', '六', '日'].map((w) => h('div', { className: 'wb-cal-dow', key: w }, w)),
            ...cells,
          ),
          h('div', { className: 'wb-legend' },
            h('span', { className: 'wb-lg' }, h('i', { className: 'wb-sw is-work' }), t('legendWork')),
            h('span', { className: 'wb-lg' }, h('i', { className: 'wb-sw is-weekend' }), t('legendWeekend')),
            h('span', { className: 'wb-lg' }, h('i', { className: 'wb-sw is-holiday' }), t('legendHoliday')),
            h('span', { className: 'wb-lg' }, h('i', { className: 'wb-sw is-makeup' }), t('legendMakeup')),
            h('span', { className: 'wb-lg' }, h('i', { className: 'wb-sw is-today' }), t('legendToday')),
            h('span', { className: 'wb-lg wb-lg-text' }, t('legendRatio')),
          ),
        ),
      )
    }

    /** 区三：完成度时间轴。 */
    function TimelineCard(props) {
      const { t, month, daily, onShift, onReset } = props
      const { year, month: m } = parseMonth(month)
      const dim = daysInMonth(year, m)

      let workDays = 0
      let workLogged = 0
      let sumTotal = 0
      let sumDone = 0
      let sumCarry = 0
      for (let day = 1; day <= dim; day += 1) {
        const d = new Date(year, m - 1, day)
        const kind = typeOfDate(d)
        const rec = daily[shortKey(d)]
        if (kind === '工作日') workDays += 1
        if (rec && rec.total > 0) {
          if (kind === '工作日') workLogged += 1
          sumTotal += rec.total
          sumDone += rec.done
          sumCarry += rec.carry || 0
        }
      }
      const monthPct = pctOf(sumDone, sumTotal)

      const weeks = []
      let current = []
      for (let day = 1; day <= dim; day += 1) {
        const d = new Date(year, m - 1, day)
        current.push(d)
        if (d.getDay() === 0 || day === dim) {
          weeks.push(current)
          current = []
        }
      }

      const todayK = dateKey(new Date())
      const rows = weeks.map((week, idx) => {
        let wdCount = 0
        let logged = 0
        let wt = 0
        let wd = 0
        let isCurrent = false
        for (const d of week) {
          if (typeOfDate(d) === '工作日') wdCount += 1
          if (dateKey(d) === todayK) isCurrent = true
          const rec = daily[shortKey(d)]
          if (rec && rec.total > 0) {
            logged += 1
            wt += rec.total
            wd += rec.done
          }
        }
        const pct = pctOf(wd, wt)
        const a = week[0]
        const b = week[week.length - 1]
        const range = `${pad2(a.getMonth() + 1)}-${pad2(a.getDate())} ~ ${pad2(b.getMonth() + 1)}-${pad2(b.getDate())}`
        return h('div', {
          className: `wb-week${pct === 100 && wt ? ' is-done' : wt ? ' is-active' : ''}${isCurrent ? ' is-current' : ''}`,
          key: `${idx}-${range}`,
        },
        h('div', { className: 'wb-week-top' },
          h('span', { className: 'wb-week-tag' }, format(t, 'weekTag', { n: idx + 1 })),
          h('span', { className: 'wb-week-range' }, `${range} · ${format(t, 'weekWorkdays', { n: wdCount })}`),
        ),
        h('div', { className: 'wb-week-right' },
          h('div', { className: 'wb-week-nums' }, wt ? `${wd} / ${wt}` : '—'),
          h('div', { className: 'wb-week-cov' }, format(t, 'weekLogged', { n: logged, m: wdCount })),
        ),
        h('div', { className: 'wb-bar' },
          h('i', { style: { width: `${pct === null ? 0 : pct}%` } }),
        ),
        h('div', { className: 'wb-week-pct' }, pct === null ? t('noData') : `${pct}%`),
        )
      })

      let warn = null
      const coverage = workDays ? workLogged / workDays : 0
      if (sumTotal === 0) warn = t('warnNoRecord')
      else if (coverage < 0.6) warn = format(t, 'warnCoverage', { logged: workLogged, total: workDays })
      else if (sumCarry / sumTotal > 0.35) warn = format(t, 'warnCarry', { pct: Math.round((sumCarry / sumTotal) * 100) })

      const canPrev = inRange(shiftMonth(month, -1))
      const canNext = inRange(shiftMonth(month, 1))

      return h('section', { className: 'wb-card' },
        h('div', { className: 'wb-card-head' },
          h('div', { className: 'wb-card-title' }, t('timelineTitle')),
          h('div', { className: 'wb-month-switch' },
            h('button', {
              className: 'wb-icon-btn', type: 'button', disabled: !canPrev, onClick: () => onShift(-1),
            }, '‹'),
            h('button', { className: 'wb-month-label', type: 'button', onClick: onReset }, `${year}.${pad2(m)}`),
            h('button', {
              className: 'wb-icon-btn', type: 'button', disabled: !canNext, onClick: () => onShift(1),
            }, '›'),
          ),
        ),
        h('div', { className: 'wb-card-body' },
          h('div', { className: 'wb-tl-head' },
            h('div', null,
              h('div', { className: 'wb-tl-label' }, t('monthDone')),
              h('div', { className: 'wb-tl-value' }, monthPct === null ? '—' : `${monthPct}%`),
              h('div', { className: 'wb-tl-frac' },
                sumTotal ? format(t, 'frac', { done: sumDone, total: sumTotal }) : t('noRecord')),
            ),
            h('div', { className: 'wb-tl-side' },
              h('div', { className: 'wb-tl-label' }, t('monthLogged')),
              h('div', { className: 'wb-tl-side-value' }, `${workLogged} / ${workDays}`),
            ),
          ),
          h('div', { className: 'wb-timeline' }, rows.length ? rows : h('div', { className: 'wb-empty' }, t('noData'))),
          h('div', { className: 'wb-summary' },
            h('div', { className: 'wb-sum-row' },
              h('span', { className: 'wb-sum-k' }, t('sumFrac')),
              h('b', null, `${sumDone} / ${sumTotal}`)),
            h('div', { className: 'wb-sum-row' },
              h('span', { className: 'wb-sum-k' }, t('sumDays')),
              h('span', { className: 'wb-sum-v' }, `${workLogged} / ${workDays}`)),
            h('div', { className: 'wb-sum-row' },
              h('span', { className: 'wb-sum-k' }, t('sumPool')),
              h('span', { className: 'wb-sum-v' }, `${sumCarry}`)),
            warn ? h('div', { className: 'wb-warn' }, warn) : null,
          ),
        ),
      )
    }

    /* ------------------------------- 主页面 ------------------------------- */

    /**
     * 完成度热力图。两种模式：
     *   - 'month'：只画当月，列 = 周，行 = 周一→周日
     *   - 'year' ：整年 53 列 × 7 行（GitHub 风格）
     * 格子颜色深浅 = 当天完成率；点格子跳到那天所在的月。
     */
    function HeatmapCard(props) {
      const { t, cache, year, month, mode, onModeChange, onPick } = props
      const [hover, setHover] = useState(null)
      const data = cache.data[year] || null
      const loading = cache.loading[year]
      const monthNum = parseMonth(month).month

      /* 要画的天序列：月模式只取当月，年模式铺满整年 */
      const cells = useMemo(() => {
        const out = []
        let cursor
        let last

        if (mode === 'month') {
          const first = new Date(year, monthNum - 1, 1)
          const offset = (first.getDay() + 6) % 7
          cursor = new Date(first)
          cursor.setDate(first.getDate() - offset)
          last = new Date(year, monthNum, 0)
          // 补齐到当月最后一个完整周
          const tailOffset = (last.getDay() + 6) % 7
          last.setDate(last.getDate() + (6 - tailOffset))
        } else {
          const first = new Date(year, 0, 1)
          const offset = (first.getDay() + 6) % 7
          cursor = new Date(first)
          cursor.setDate(first.getDate() - offset)
          last = new Date(year, 11, 31)
          const tailOffset = (last.getDay() + 6) % 7
          last.setDate(last.getDate() + (6 - tailOffset))
        }

        while (cursor <= last && out.length < 400) {
          const k = dateKey(cursor)
          const inScope = mode === 'month'
            ? cursor.getMonth() === monthNum - 1 && cursor.getFullYear() === year
            : cursor.getFullYear() === year
          const rec = inScope ? findRecord(data, k) : null
          const kind = typeOfDate(cursor)
          out.push({
            key: k,
            day: cursor.getDate(),
            monthOfCell: cursor.getMonth() + 1,
            inScope,
            kind,
            rec,
            pct: rec && rec.total > 0 ? pctOf(rec.done, rec.total) : null,
            pctNum: rec && rec.total ? rec.done / rec.total : null,
          })
          cursor.setDate(cursor.getDate() + 1)
        }
        return out
      }, [year, monthNum, mode, data])

      /* 按周分列 */
      const columns = useMemo(() => {
        const cols = []
        for (let i = 0; i < cells.length; i += 7) cols.push(cells.slice(i, i + 7))
        return cols
      }, [cells])

      /* 月份标签：年模式标 1-12 月起点；月模式只标一次 */
      const months = useMemo(() => {
        if (mode === 'month') return []
        const marks = []
        let lastMonth = -1
        columns.forEach((col, idx) => {
          const hit = col.find((c) => c.inScope)
          if (!hit) return
          const m = hit.monthOfCell
          if (m !== lastMonth) {
            marks.push({ idx, label: m + '月' })
            lastMonth = m
          }
        })
        return marks
      }, [columns, mode])

      /* 统计：月模式统计当月，年模式统计全年 */
      const stats = useMemo(() => {
        let logged = 0
        let done = 0
        let total = 0
        for (const c of cells) {
          if (!c.inScope || !c.rec || !c.rec.total) continue
          logged += 1
          done += c.rec.done
          total += c.rec.total
        }
        return { logged, done, total, rate: pctOf(done, total) }
      }, [cells])

      const level = (c) => {
        if (!c.inScope) return 'out'
        if (c.kind === '节假日') return 'holiday'
        if (c.pctNum === null) return c.kind === '周末' ? 'weekend' : 'empty'
        if (c.pctNum >= 1) return 'l4'
        if (c.pctNum >= 0.75) return 'l3'
        if (c.pctNum >= 0.5) return 'l2'
        if (c.pctNum > 0) return 'l1'
        return 'l0'
      }

      const title = mode === 'month'
        ? year + ' 年 ' + monthNum + ' 月'
        : year + ' 年'

      /* 每列一周：grid 用 grid-auto-flow:column，纵向 7 行 = 星期，横向 = 周 */
      const cellEl = (c) => h('button', {
        key: c.key,
        type: 'button',
        className: 'wb-heat-cell is-' + level(c)
          + (c.key === dateKey(new Date()) ? ' is-today' : '')
          + (hover && hover.key === c.key ? ' is-hover' : ''),
        disabled: !c.inScope,
        onMouseEnter: () => setHover(c),
        onMouseLeave: () => setHover(null),
        onClick: () => c.inScope && onPick(c.key.slice(0, 7)),
      })
      const cells0 = []
      for (let ci = 0; ci < columns.length; ci += 1) {
        for (let di = 0; di < 7; di += 1) {
          const c = columns[ci][di]
          if (c) cells0.push(cellEl(c))
        }
      }

      const monthRow = columns.map((_, idx) => {
        const mark = months.find((m) => m.idx === idx)
        return h('span', { className: 'wb-heat-month', key: idx }, mark ? mark.label : '')
      })

      const tip = hover
        ? hover.key + ' · ' + hover.kind + (hover.rec && hover.rec.total
          ? ' · ' + hover.rec.done + '/' + hover.rec.total + '（' + hover.pct + '%）'
          : ' · ' + t('unrecorded'))
        : t('heatHint')

      /* 列数直接喂给 grid，月模式与年模式共用同一套尺寸逻辑 */
      const cols = Math.max(columns.length, 1)
      /* 只声明按列填充；行高与格子尺寸由 CSS 变量统一控制，避免被拉伸 */
      const gridStyle = { gridAutoFlow: 'column' }

      return h('section', {
        className: 'wb-card wb-heat-card' + (mode === 'month' ? ' is-month' : ''),
      },
        h('div', { className: 'wb-card-head' },
          h('div', { className: 'wb-month-switch wb-heat-scope' },
            h('button', {
              className: 'wb-view-btn' + (mode === 'month' ? ' is-on' : ''),
              type: 'button',
              onClick: () => onModeChange('month'),
            }, monthNum + ' 月'),
            h('button', {
              className: 'wb-view-btn' + (mode === 'year' ? ' is-on' : ''),
              type: 'button',
              onClick: () => onModeChange('year'),
            }, year + ' 年'),
          ),
          h('div', { className: 'wb-heat-stats' },
            h('span', null, t('heatDays') + ' ' + stats.logged + ' 天'),
            h('span', null, t('heatTasks') + ' ' + stats.done + '/' + stats.total),
            h('span', { className: 'wb-heat-rate' }, stats.rate === null ? '—' : stats.rate + '%'),
          ),
        ),
        h('div', { className: 'wb-card-body' },
          loading && !data
            ? h('div', { className: 'wb-empty' }, t('loading'))
            : h('div', { className: 'wb-heat-wrap' },
              h('div', { className: 'wb-heat-dows' },
                ['一', '', '三', '', '五', '', '日'].map((d, i) => h('span', { key: i }, d))),
              h('div', { className: 'wb-heat-right' },
                mode === 'year'
                  ? h('div', { className: 'wb-heat-months', style: gridStyle }, ...monthRow)
                  : null,
                h('div', { className: 'wb-heat-grid', style: gridStyle }, ...cells0),
              ),
            ),
          h('div', { className: 'wb-heat-foot' },
            h('div', { className: 'wb-heat-tip' }, tip),
            h('div', { className: 'wb-heat-legend' },
              h('span', null, t('heatLess')),
              ['l0', 'l1', 'l2', 'l3', 'l4'].map((lv) => h('i', { key: lv, className: 'wb-heat-sw is-' + lv })),
              h('span', null, t('heatMore')),
            ),
          ),
        ),
      )
    }

    /** 从按年的缓存里找某天的记录。cache 形如 { '2026-11': { '11-17': {...} } } */
    function findRecord(yearData, dayKey) {
      if (!yearData) return null
      const monthRecs = yearData[dayKey.slice(0, 7)]
      if (!monthRecs) return null
      return monthRecs[dayKey.slice(5)] || null
    }

    function WorkbenchPage() {
      const [month, setMonth] = useState(() => monthKey(new Date().getFullYear(), new Date().getMonth() + 1))
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const [notice, setNotice] = useState('')
      const [selected, setSelected] = useState(() => shortKey(new Date()))
      const [prefs, setPrefs] = useState(() => loadPrefs())
      // 年度格子图缓存：{ data: { 2026: { '2026-11': {...} } }, loading: { 2026: bool } }
      const [heatCache, setHeatCache] = useState({ data: {}, loading: {} })
      const [heatStamp, setHeatStamp] = useState(0)
      // 热力图范围：'month' 当月 / 'year' 全年
      const [heatMode, setHeatMode] = useState('month')
      const heatYear = parseMonth(month).year
      const noticeTimer = useRef(null)
      const runtime = WorkbenchPage.runtime
      const t = runtime.t

      const showNotice = useCallback((text) => {
        setNotice(text)
        if (noticeTimer.current) clearTimeout(noticeTimer.current)
        noticeTimer.current = setTimeout(() => setNotice(''), NOTICE_MS)
      }, [])

      const refresh = useCallback(async (mk, create) => {
        setBusy(true)
        setError('')
        try {
          const result = await loadMonth(mk, create)
          setData(result)
          if (result.created) showNotice(format(t, 'createHint', { file: result.file }))
        } catch (e) {
          setError(messageOf(e))
        } finally {
          setBusy(false)
        }
      }, [showNotice, t])

      // 打开页面即读取；切月也重新读——Obsidian 是唯一数据源
      useEffect(() => {
        refresh(month, true)
      }, [month, refresh])

      // 年度格子图：当年数据没缓存过就去拉；写入后（heatStamp 变）强制重拉
      useEffect(() => {
        let cancelled = false
        setHeatCache((prev) => {
          if (prev.data[heatYear] && !heatStamp) return prev
          return { ...prev, loading: { ...prev.loading, [heatYear]: true } }
        })
        loadYear(heatYear)
          .then((months) => {
            if (cancelled) return
            setHeatCache((prev) => ({
              data: { ...prev.data, [heatYear]: months },
              loading: { ...prev.loading, [heatYear]: false },
            }))
          })
          .catch(() => {
            if (cancelled) return
            setHeatCache((prev) => ({
              data: { ...prev.data, [heatYear]: prev.data[heatYear] || {} },
              loading: { ...prev.loading, [heatYear]: false },
            }))
          })
        return () => {
          cancelled = true
        }
      }, [heatYear, heatStamp])

      useEffect(() => () => {
        if (noticeTimer.current) clearTimeout(noticeTimer.current)
      }, [])

      const shift = useCallback((delta) => {
        setMonth((prev) => {
          const next = shiftMonth(prev, delta)
          return inRange(next) ? next : prev
        })
      }, [])

      const daily = (data && data.daily) || {}
      const tasksByDate = (data && data.tasks) || {}
      const deferredItems = (data && data.deferred) || []
      const dayRec = ((data && data.daily) || {})[selected] || {}
      const dayTasks = tasksByDate[selected] || []
      const selectedDate = useMemo(() => {
        const [mm, dd] = selected.split('-').map((x) => parseInt(x, 10))
        const { year } = parseMonth(month)
        return new Date(year, mm - 1, dd)
      }, [selected, month])

      const dayLabel = `${selectedDate.getFullYear()} 年 ${selectedDate.getMonth() + 1} 月 ${selectedDate.getDate()} 日 · ${DOW[selectedDate.getDay()]}`
      const isToday = shortKey(new Date()) === selected

      /** 三个写入动作共用：调用、刷新数据、提示。失败不吞错。 */
      const runWrite = useCallback(async (fn, successKey) => {
        setBusy(true)
        try {
          const next = await fn()
          setData(next)
          // 写完让年度格子图丢掉旧缓存重拉，保证和文件一致
          setHeatStamp((n) => n + 1)
          showNotice(t(successKey))
        } catch (e) {
          showNotice(format(t, 'taskFailed', { msg: messageOf(e) }))
        } finally {
          setBusy(false)
        }
      }, [showNotice, t])

      const addTask = useCallback((title) => {
        runWrite(
          () => writeTask(month, { op: 'add', date: selected, title, tag: '临时' }),
          'taskAdded',
        )
      }, [month, selected, runWrite])

      const toggleTask = useCallback((task) => {
        runWrite(
          () => writeTask(month, { op: 'toggle', date: selected, title: task.title, done: !task.done }),
          'taskToggled',
        )
      }, [month, selected, runWrite])

      /** 保存今日总结与复盘：两个字段各写一次，同一天多次保存覆盖。 */
      const saveNote = useCallback((summary, review) => {
        setBusy(true)
        ;(async () => {
          try {
            let next = null
            const cur = ((data && data.daily) || {})[selected] || {}
            if (summary !== (cur.summary || '')) {
              next = await writeNote(month, selected, 'summary', summary)
            }
            if (review !== (cur.review || '')) {
              next = await writeNote(month, selected, 'review', review)
            }
            if (next) setData(next)
            setHeatStamp((n) => n + 1)
            showNotice(t('noteSaved'))
          } catch (e) {
            showNotice(format(t, 'taskFailed', { msg: messageOf(e) }))
          } finally {
            setBusy(false)
          }
        })()
      }, [month, selected, data, showNotice, t])

      /** 延期项打勾：写回它登记的那一天的章节，并记实际完成日。 */
      const toggleDeferred = useCallback((item) => {
        const today = shortKey(new Date())
        runWrite(
          () => writeTask(month, {
            op: 'toggle',
            date: item.date,
            title: item.task.title,
            done: true,
            doneAt: today,
          }),
          'taskToggled',
        )
      }, [month, runWrite])

      const deleteTask = useCallback((task) => {
        runWrite(
          () => writeTask(month, { op: 'delete', date: selected, title: task.title }, 'DELETE'),
          'taskDeleted',
        )
      }, [month, selected, runWrite])

      const addLink = useCallback((title, url) => {
        setPrefs((prev) => {
          if (prev.links.some((l) => l.url === url)) return prev
          const next = { ...prev, links: [...prev.links, { title, url }] }
          savePrefs(next)
          return next
        })
      }, [])

      const removeLink = useCallback((url) => {
        setPrefs((prev) => {
          const reminders = { ...prev.reminders }
          delete reminders[url]
          const next = { ...prev, links: prev.links.filter((l) => l.url !== url), reminders }
          savePrefs(next)
          return next
        })
      }, [])

      const toggleReminder = useCallback((url) => {
        setPrefs((prev) => {
          const reminders = { ...prev.reminders, [url]: !prev.reminders[url] }
          if (!reminders[url]) delete reminders[url]
          const next = { ...prev, reminders }
          savePrefs(next)
          return next
        })
      }, [])

      const body = error
        ? h('div', { className: 'wb-error' }, format(t, 'loadFailed', { msg: error }))
        : !data
          ? h('div', { className: 'wb-empty wb-loading' }, t('loading'))
          : h('div', { className: 'wb-day-stack' },
            h(DeferredPanel, {
              t,
              items: deferredItems,
              busy,
              onToggle: toggleDeferred,
            }),
            h(DayColumnInner, {
              t, dayLabel,
              dayType: typeOfDate(selectedDate),
              tasks: dayTasks,
              isToday,
              busy,
              onAdd: addTask,
              onToggle: toggleTask,
              onDelete: deleteTask,
              notice,
            }),
            h(NotePanel, {
              t,
              date: selected,
              summary: dayRec.summary || '',
              review: dayRec.review || '',
              busy,
              isToday: selected === shortKey(new Date()),
              onSave: saveNote,
            }),

          )

      return h('div', { className: 'wb-page' },
        h('header', { className: 'wb-header' },
          h('div', { className: 'wb-brand' },
            h('div', { className: 'wb-brand-tile' }, '台'),
            h('div', null,
              h('div', { className: 'wb-brand-name' }, t('pageTitle')),
              h('div', { className: 'wb-brand-sub' }, t('pageIntro')),
            ),
          ),
          h('div', { className: 'wb-header-right' },
            h('button', {
              className: 'wb-btn wb-btn-sm', type: 'button', disabled: busy,
              onClick: () => refresh(month, false),
            }, t('refresh')),
            h('button', { className: 'wb-btn wb-btn-sm', type: 'button', onClick: runtime.back }, t('back')),
          ),
        ),

        /* 左右两列：左栏内容，右栏日历与时间轴。右栏从顶栏下方即开始，整体上移。 */
        h('div', { className: 'wb-main' },
          h('div', { className: 'wb-left' },
            data
              ? h(SourceBar, {
                t,
                file: data.file,
                month: data.month,
                created: data.created,
                exists: data.exists,
                vault: data.vault,
                onCopy: (path) => {
                  writeClipboard(path).then((ok) => showNotice(ok ? t('sourceCopied') : t('copyFailed')))
                },
              })
              : null,

            h(LinksPanel, {
              t,
              links: prefs.links,
              reminders: prefs.reminders,
              onAdd: addLink,
              onRemove: removeLink,
              onToggle: toggleReminder,
            }),

            h(HeatmapCard, {
              t,
              year: heatYear,
              month,
              mode: heatMode,
              cache: heatCache,
              onModeChange: setHeatMode,
              onPick: (mk) => setMonth(mk),
            }),

            body,
          ),

          h('aside', { className: 'wb-right' },
            h(CalendarCard, {
              t, month, daily, selected,
              onSelect: setSelected,
              onShift: shift,
              onToday: () => {
                const now = new Date()
                const mk = monthKey(now.getFullYear(), now.getMonth() + 1)
                if (inRange(mk)) {
                  setMonth(mk)
                  setSelected(shortKey(now))
                }
              },
            }),
            h(TimelineCard, {
              t, month, daily,
              onShift: shift,
              onReset: () => {
                const now = new Date()
                const mk = monthKey(now.getFullYear(), now.getMonth() + 1)
                if (inRange(mk)) setMonth(mk)
              },
            }),
          ),
        ),
      )
    }

    /* -------------------------------- 样式 -------------------------------- */

    const CSS = `
.wb-page{display:flex;flex-direction:column;gap:14px;padding:20px 24px 32px;box-sizing:border-box;
  height:100%;max-height:100%;overflow-y:auto;overflow-x:hidden;
  /* 黑金主题 */
  --wb-page:#0E0E10;--wb-card:#17181B;--wb-card-2:#1E2024;
  --wb-ink:#F2EFE9;--wb-muted:#8E8A82;--wb-line:#2B2D31;
  --wb-gold:#C9A227;--wb-gold-soft:#2E2716;--wb-gold-line:#5A4A1E;--wb-gold-bright:#E2BE43;
  --wb-dim:#232529;--wb-track:#2A2C31;--wb-dark:#0A0A0C;
  /* 兼容旧变量名，映射到金色系 */
  --wb-accent:#C9A227;--wb-accent-soft:#2E2716;--wb-warm:#1E2024;--wb-warm-line:#5A4A1E;
  --wb-grey:#232529;
  background:var(--wb-page);color:var(--wb-ink);
  font-family:"Inter","PingFang SC","Microsoft YaHei",system-ui,sans-serif;font-size:14px;line-height:1.5}
.wb-page *{box-sizing:border-box}
.wb-header{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
.wb-brand{display:flex;align-items:center;gap:10px}
.wb-brand-tile{width:36px;height:36px;border-radius:10px;background:var(--wb-accent);color:var(--wb-card);display:grid;place-items:center;font-weight:800;font-size:15px}
.wb-brand-name{font-size:17px;font-weight:700;line-height:1.2}
.wb-brand-sub{font-size:12px;color:var(--wb-muted)}
.wb-header-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.wb-file-chip{font-size:11px;font-weight:650;color:var(--wb-accent);background:var(--wb-warm);border:1px solid var(--wb-warm-line);border-radius:999px;padding:5px 10px;white-space:nowrap}
.wb-btn{height:34px;padding:0 14px;border-radius:8px;border:1px solid var(--wb-line);background:var(--wb-card);color:var(--wb-ink);font-size:13px;font-weight:650;cursor:pointer;white-space:nowrap;transition:.15s}
.wb-btn:hover:not(:disabled){background:var(--wb-warm);border-color:var(--wb-warm-line)}
.wb-btn:disabled{opacity:.45;cursor:not-allowed}
.wb-btn-sm{height:30px;padding:0 11px;font-size:12px}
.wb-btn-xs{height:26px;padding:0 9px;font-size:11px;border-radius:6px;flex:0 0 auto}
.wb-btn-xs.is-ok{background:var(--wb-accent-soft);border-color:var(--wb-warm-line);color:var(--wb-accent)}
.wb-source{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 12px;border-radius:10px;
  background:var(--wb-warm);border:1px dashed var(--wb-warm-line);color:var(--wb-accent)}
.wb-source-icon{display:flex;color:var(--wb-accent);flex:0 0 auto}
.wb-source-label{font-size:11px;font-weight:750;letter-spacing:.2px;white-space:nowrap}
.wb-source-path{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;font-weight:600;
  color:var(--wb-ink);background:var(--wb-card);border:1px solid var(--wb-line);border-radius:5px;padding:2px 7px;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;max-width:100%}
.wb-source-status{font-size:10.5px;font-weight:700;color:#8E8A82;background:var(--wb-grey);border-radius:5px;padding:2px 7px}
.wb-source-badge{font-size:10px;font-weight:750;color:var(--wb-card);background:var(--wb-accent);border-radius:5px;padding:2px 7px;white-space:nowrap}
.wb-source-note{font-size:11px;color:var(--wb-muted);flex:1;min-width:120px}
.wb-source-actions{display:flex;gap:6px;margin-left:auto;flex:0 0 auto}
.wb-btn-ghost{background:transparent}
.wb-card{background:var(--wb-card);border:1px solid var(--wb-line);border-radius:14px;box-shadow:0 1px 2px rgba(23,25,29,.04)}
.wb-card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px 0;flex-wrap:wrap}
.wb-card-title{font-size:15px;font-weight:700}
.wb-card-meta{font-size:12px;color:var(--wb-muted);font-weight:600}
.wb-card-body{padding:12px 18px 16px}
.wb-links{display:flex;flex-direction:column;gap:6px;padding:12px 18px 0}
.wb-link{display:flex;align-items:center;gap:6px;background:var(--wb-card-2);border-radius:9px;padding:0 6px 0 0}
.wb-link-main{flex:1;min-width:0;display:flex;align-items:center;gap:8px;padding:9px 10px;color:var(--wb-ink);text-decoration:none;border-radius:9px}
.wb-link-main:hover{background:var(--wb-warm)}
.wb-link-dot{width:8px;height:8px;border-radius:50%;background:#3E3B35;flex:0 0 auto}
.wb-link-dot[data-on="1"]{background:var(--wb-accent);box-shadow:0 0 0 3px var(--wb-accent-soft)}
.wb-link-title{font-size:13.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wb-link-badge{font-size:10px;font-weight:700;color:var(--wb-accent);background:var(--wb-accent-soft);border-radius:5px;padding:2px 6px;flex:0 0 auto}
.wb-icon-btn{width:26px;height:26px;border:0;background:transparent;border-radius:6px;color:var(--wb-muted);font-size:14px;line-height:1;cursor:pointer;display:grid;place-items:center;flex:0 0 auto}
.wb-icon-btn:hover:not(:disabled){background:var(--wb-card);color:var(--wb-accent)}
.wb-icon-btn:disabled{opacity:.35;cursor:not-allowed}
.wb-icon-btn-danger:hover{background:var(--wb-accent-soft);color:var(--wb-accent)}
.wb-add-row{display:flex;gap:8px;padding:10px 18px 16px;flex-wrap:wrap}
.wb-input{height:34px;min-width:120px;flex:1;padding:0 10px;border-radius:8px;border:1px solid var(--wb-line);background:var(--wb-card);font:inherit;font-size:13px;color:var(--wb-ink);outline:none}
.wb-input:focus{border-color:var(--wb-accent);box-shadow:0 0 0 3px var(--wb-accent-soft)}
.wb-input-title{flex:0 0 160px}
.wb-main{display:grid;grid-template-columns:minmax(0,1fr) 420px;gap:16px;align-items:start;padding-bottom:8px}
.wb-left{display:flex;flex-direction:column;gap:14px;min-width:0}
.wb-day-stack{display:flex;flex-direction:column;gap:14px;min-width:0}
.wb-page::-webkit-scrollbar{width:10px}
.wb-page::-webkit-scrollbar-track{background:transparent}
.wb-page::-webkit-scrollbar-thumb{background:#4A4740;border-radius:5px;border:2px solid var(--wb-page)}
.wb-page::-webkit-scrollbar-thumb:hover{background:#4A4740}
.wb-col{display:flex;flex-direction:column;gap:12px;min-width:0}
.wb-day{display:flex;flex-direction:column;gap:12px;min-width:0}
.wb-day-head{display:flex;align-items:flex-end;justify-content:space-between;gap:12px}
.wb-day-title{font-size:20px;font-weight:750;letter-spacing:-.2px}
.wb-day-sub{font-size:12px;color:var(--wb-muted);margin-top:3px}
.wb-pill{display:inline-flex;align-items:center;height:28px;padding:0 11px;border-radius:999px;background:var(--wb-accent-soft);color:var(--wb-accent);font-size:12px;font-weight:700;white-space:nowrap}
.wb-pill.is-muted{background:var(--wb-grey);color:#8E8A82}
.wb-task{display:flex;align-items:center;gap:10px;padding:9px 11px;border-radius:9px;background:var(--wb-card-2)}
.wb-task + .wb-task{margin-top:6px}
.wb-task.is-done{background:var(--wb-warm)}
.wb-tick{flex:0 0 20px;width:20px;height:20px;border-radius:6px;border:1.5px solid #4A4740;background:var(--wb-card);display:grid;place-items:center}
.wb-tick-btn{padding:0;cursor:pointer;transition:.12s}
.wb-tick-btn:hover:not(:disabled){border-color:var(--wb-accent)}
.wb-tick-btn:disabled{opacity:.5;cursor:progress}
.wb-task-del{flex:0 0 auto;width:22px;height:22px;border:0;border-radius:5px;background:transparent;color:#4A4740;font-size:14px;line-height:1;cursor:pointer;opacity:0;transition:.12s;padding:0}
.wb-task:hover .wb-task-del{opacity:1}
.wb-task-del:hover{background:var(--wb-accent-soft);color:var(--wb-accent)}
.wb-task-del:disabled{opacity:.3;cursor:progress}
.wb-add-task{margin-top:10px;padding:0}
.wb-task.is-done .wb-tick{background:var(--wb-accent);border-color:var(--wb-accent)}
.wb-task-main{flex:1;min-width:0}
.wb-task-title{font-size:14px;font-weight:600;line-height:1.45;word-break:break-word}
.wb-task.is-done .wb-task-title{font-weight:500;color:#8E8A82;text-decoration:line-through;text-decoration-color:#4A4740}
.wb-task-tag{flex:0 0 auto;font-size:10.5px;font-weight:700;color:var(--wb-accent);background:var(--wb-accent-soft);border-radius:5px;padding:2px 7px}
.wb-task.is-done .wb-task-tag{color:#9A9489;background:#26282C}
.wb-empty{padding:16px 12px;text-align:center;color:var(--wb-muted);font-size:12.5px;background:var(--wb-card-2);border-radius:9px}
.wb-loading{background:var(--wb-card)}
.wb-notice{margin-top:4px;padding:9px 12px;border-radius:9px;background:var(--wb-dark);color:#F2EFE9;font-size:12px;font-weight:600}
.wb-error{padding:14px 16px;border-radius:12px;background:var(--wb-accent-soft);color:var(--wb-accent);font-size:13px;font-weight:650;border:1px solid var(--wb-warm-line)}
.wb-toolbar{display:flex;align-items:center;gap:4px}
.wb-cal-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:5px}
.wb-cal-dow{text-align:center;font-size:10.5px;font-weight:700;color:var(--wb-muted);padding-bottom:2px}
.wb-cell{position:relative;aspect-ratio:1/1;border-radius:8px;border:1px solid transparent;background:var(--wb-card);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;cursor:pointer;padding:0;font:inherit;color:inherit;transition:.12s}
.wb-cell:hover{border-color:#3E3B35;transform:translateY(-1px)}
.wb-cell.is-blank{background:transparent;border:0;cursor:default}
.wb-cell-num{font-size:12px;font-weight:600;line-height:1;color:var(--wb-ink)}
.wb-cell-ratio{font-size:9.5px;font-weight:600;line-height:1;color:var(--wb-muted)}
.wb-cell.is-weekend{background:#1A1C1F}
.wb-cell.is-weekend .wb-cell-num{color:#8E8A82}
.wb-cell.is-holiday{background:var(--wb-warm);border-color:var(--wb-warm-line)}
.wb-cell.is-holiday .wb-cell-num{color:var(--wb-accent)}
.wb-cell.is-holiday .wb-cell-ratio{color:var(--wb-accent);font-weight:700}
.wb-cell.is-makeup{background:#1C2229;border-color:#33404D}
.wb-cell.is-makeup::after{content:"班";position:absolute;top:2px;right:3px;font-size:8px;font-weight:700;color:#7FA3C0;line-height:1}
.wb-cell.is-today{border-color:var(--wb-accent);border-width:2px;box-shadow:0 0 0 3px var(--wb-accent-soft)}
.wb-cell.is-active{outline:2px solid var(--wb-accent);outline-offset:1px}
.wb-legend{display:flex;flex-wrap:wrap;gap:7px 12px;margin-top:12px;padding-top:10px;border-top:1px dashed var(--wb-line)}
.wb-lg{display:inline-flex;align-items:center;gap:5px;font-size:10.5px;color:var(--wb-muted)}
.wb-lg-text{font-style:italic}
.wb-sw{width:11px;height:11px;border-radius:3px;border:1px solid var(--wb-line);flex:0 0 auto}
.wb-sw.is-work{background:var(--wb-card)}
.wb-sw.is-weekend{background:#1A1C1F}
.wb-sw.is-holiday{background:var(--wb-warm);border-color:var(--wb-warm-line)}
.wb-sw.is-makeup{background:#1C2229;border-color:#33404D}
.wb-sw.is-today{background:var(--wb-card);border-color:var(--wb-accent);border-width:2px}
.wb-month-switch{display:inline-flex;align-items:center;gap:2px;background:var(--wb-warm);border:1px solid var(--wb-warm-line);border-radius:9px;padding:2px}
.wb-month-label{border:0;background:transparent;font:inherit;font-size:12px;font-weight:700;color:var(--wb-ink);padding:0 6px;height:26px;border-radius:6px;cursor:pointer}
.wb-month-label:hover{background:var(--wb-card);color:var(--wb-accent)}
.wb-tl-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.wb-tl-label{font-size:11px;font-weight:700;color:var(--wb-muted);letter-spacing:.3px}
.wb-tl-value{font-size:26px;font-weight:800;color:var(--wb-accent);line-height:1.1;letter-spacing:-.5px;margin-top:2px}
.wb-tl-frac{font-size:11.5px;color:var(--wb-muted);font-weight:600;margin-top:2px}
.wb-tl-side{text-align:right}
.wb-tl-side-value{font-size:17px;font-weight:800;margin-top:2px}
.wb-timeline{position:relative;margin-top:14px}
.wb-week{position:relative;display:grid;grid-template-columns:1fr auto;gap:2px 10px;padding:8px 8px 8px 24px;border-radius:8px}
.wb-week:hover{background:#1B1D21}
.wb-week::before{content:"";position:absolute;left:10px;top:0;bottom:0;width:2px;background:var(--wb-track)}
.wb-week:first-child::before{top:13px}
.wb-week:last-child::before{bottom:calc(100% - 15px)}
.wb-week::after{content:"";position:absolute;left:5px;top:12px;width:12px;height:12px;border-radius:50%;background:var(--wb-card);border:2px solid var(--wb-line);z-index:1}
.wb-week.is-active::after{border-color:var(--wb-accent)}
.wb-week.is-done::after{border-color:var(--wb-accent);background:var(--wb-accent)}
.wb-week.is-current{background:var(--wb-accent-soft)}
.wb-week.is-current::after{border-color:var(--wb-accent);background:var(--wb-accent);box-shadow:0 0 0 3px var(--wb-accent-soft)}
.wb-week-top{display:flex;align-items:baseline;gap:7px;min-width:0}
.wb-week-tag{font-size:11.5px;font-weight:750;white-space:nowrap}
.wb-week-range{font-size:10.5px;color:var(--wb-muted);font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wb-week-right{text-align:right}
.wb-week-nums{font-size:12.5px;font-weight:750}
.wb-week-cov{font-size:10px;color:var(--wb-muted);font-weight:500}
.wb-bar{grid-column:1/-1;height:5px;border-radius:999px;background:var(--wb-track);overflow:hidden;margin-top:4px}
.wb-bar > i{display:block;height:100%;border-radius:999px;background:var(--wb-accent);transition:width .4s}
.wb-week-pct{grid-column:1/-1;text-align:right;font-size:10px;color:var(--wb-muted);font-weight:650;margin-top:-1px}
.wb-summary{margin-top:12px;padding:12px;border-radius:10px;background:var(--wb-dark);color:#F2EFE9}
.wb-sum-row{display:flex;justify-content:space-between;align-items:baseline;gap:10px;font-size:12px}
.wb-sum-row + .wb-sum-row{margin-top:7px}
.wb-sum-k{color:#8E8A82;font-weight:500}
.wb-sum-row b{font-size:17px;font-weight:800}
.wb-sum-v{font-weight:700}
.wb-warn{margin-top:9px;padding:7px 9px;border-radius:7px;font-size:11px;line-height:1.5;background:rgba(255,255,255,.08);color:#D8C48A}


/* ---------- 今日复盘总结 ---------- */
.wb-note{border-color:var(--wb-gold-line)}
.wb-note-actions{display:flex;align-items:center;gap:8px}
.wb-note-dirty{font-size:10.5px;font-weight:700;color:var(--wb-gold);background:var(--wb-gold-soft);border-radius:5px;padding:2px 7px}
.wb-note-body{display:flex;flex-direction:column;gap:10px}
.wb-note-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
.wb-note-field{display:flex;flex-direction:column;gap:6px;min-width:0}
.wb-note-label{font-size:11.5px;font-weight:750;color:var(--wb-gold);letter-spacing:.3px}
.wb-note-input{width:100%;box-sizing:border-box;padding:10px 12px;border-radius:9px;
  border:1px solid var(--wb-line);background:var(--wb-card-2);color:var(--wb-ink);
  font:inherit;font-size:13px;line-height:1.65;resize:vertical;outline:none;min-height:96px}
.wb-note-input:focus{border-color:var(--wb-gold);box-shadow:0 0 0 3px var(--wb-gold-soft)}
.wb-note-input::placeholder{color:#5E5A52}
.wb-note-input:disabled{opacity:.6}
.wb-note-tip{font-size:10.5px;color:var(--wb-muted);font-weight:600;min-height:14px}
/* ---------- 常去链接（卡片式） ---------- */
.wb-links-tools{display:flex;align-items:center;gap:10px}
.wb-links-form{display:flex;gap:8px;padding:0 0 12px;flex-wrap:wrap}
.wb-links-form .wb-input{flex:1 1 140px;min-width:0}
.wb-links-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:10px;margin-top:4px}
.wb-linkcard{position:relative;display:flex;flex-direction:column;gap:4px;padding:12px 12px 10px;border-radius:12px;
  background:linear-gradient(160deg, color-mix(in srgb, var(--tint) 18%, var(--wb-card-2)) 0%, var(--wb-card-2) 70%);
  border:1px solid var(--wb-line);text-decoration:none;color:var(--wb-ink);overflow:hidden;
  transition:transform .14s,border-color .14s,box-shadow .14s;min-height:92px}
.wb-linkcard:hover{transform:translateY(-2px);border-color:color-mix(in srgb, var(--tint) 60%, var(--wb-line));
  box-shadow:0 6px 18px rgba(0,0,0,.35)}
.wb-linkcard.is-pinned{border-color:var(--wb-gold)}
.wb-linkcard-top{display:flex;align-items:center;justify-content:space-between;gap:6px}
.wb-linkcard-ico{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;
  background:color-mix(in srgb, var(--tint) 30%, transparent);color:var(--tint);
  font-weight:800;font-size:13px;border:1px solid color-mix(in srgb, var(--tint) 45%, transparent)}
.wb-linkcard-pin{font-size:11px;color:var(--wb-gold)}
.wb-linkcard-name{font-size:13px;font-weight:700;line-height:1.35;overflow:hidden;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word}
.wb-linkcard-host{font-size:10.5px;color:var(--wb-muted);font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wb-linkcard-actions{display:flex;gap:2px;opacity:0;transition:.14s;position:absolute;right:6px;bottom:6px}
.wb-linkcard:hover .wb-linkcard-actions{opacity:1}
.wb-linkcard-btn{width:20px;height:20px;border:0;border-radius:5px;background:rgba(0,0,0,.35);color:var(--wb-muted);
  font-size:11px;line-height:1;cursor:pointer;display:grid;place-items:center;padding:0}
.wb-linkcard-btn:hover{background:var(--wb-gold-soft);color:var(--wb-gold)}
.wb-linkcard-btn.is-danger:hover{background:#3A1E1E;color:#E0837A}
.wb-links-empty{padding:20px 12px;background:var(--wb-card-2);border-radius:10px}
.wb-btn-gold{background:var(--wb-gold);border-color:var(--wb-gold);color:#15150F;font-weight:800}
.wb-btn-gold:hover{background:var(--wb-gold-bright);border-color:var(--wb-gold-bright)}

/* 窄屏：两列并一列 */
@media (max-width:1180px){
  .wb-main{grid-template-columns:minmax(0,1fr)}
  .wb-right{position:static}
}

/* ---------- 延期未完成 ---------- */
.wb-deferred{border-color:var(--wb-gold-line);background:linear-gradient(180deg,#1F1B13 0%,var(--wb-card) 100%)}
.wb-deferred.is-empty{border-color:var(--wb-line);background:var(--wb-card)}
.wb-deferred-title{gap:8px}
.wb-deferred-dot{width:8px;height:8px;border-radius:50%;background:var(--wb-accent);flex:0 0 auto;box-shadow:0 0 0 3px var(--wb-accent-soft)}
.wb-deferred.is-empty .wb-deferred-dot{background:#4A4740;box-shadow:none}
.wb-task-deferred{background:#231D12;border:1px dashed var(--wb-gold-line)}
.wb-task-deferred .wb-tick{border-color:var(--wb-accent,var(--wb-gold));border-style:dashed}
.wb-task-deferred .wb-tick-btn:hover:not(:disabled){border-style:solid;background:var(--wb-accent-soft,var(--wb-gold-soft))}
.wb-task-deferred.is-late{background:#2A2013;border-color:#6B5526}
.wb-task-sub{font-size:10.5px;color:var(--wb-muted);margin-top:2px;font-weight:600;font-variant-numeric:tabular-nums}
.wb-deferred-late{color:var(--wb-accent,var(--wb-gold));font-weight:750}
.wb-deferred .wb-card-body{padding-top:10px}
/* ---------- 年度格子图（GitHub 贡献图风格） ---------- */
.wb-heat-head-left{display:flex;align-items:center;gap:8px}
.wb-heat-year{cursor:default}
.wb-heat-year:hover{background:transparent;color:var(--wb-ink)}
.wb-heat-scope{flex:0 0 auto}
.wb-heat-scope .wb-view-btn{height:27px;padding:0 12px;font-size:12px}

/* 热力图：格子尺寸由列数决定，月视图与年视图高度一致、格子大小一致 */
/* 热力图：纵向 7 行 = 星期，横向 N 列 = 周。月/年共用同一套尺寸，整体居中 */
.wb-heat-card{width:100%;overflow:hidden}
.wb-heat-card .wb-card-body{display:flex;flex-direction:column;gap:10px;align-items:center}
.wb-heat-stats{align-self:stretch;display:flex;align-items:center;gap:14px;font-size:12px;color:var(--wb-muted);font-weight:600;flex-wrap:wrap}
.wb-heat-rate{font-size:15px;font-weight:800;color:var(--wb-gold)}

/* 整块居中：星期标签列 + 网格列 */
.wb-heat-wrap{display:inline-flex;gap:8px;align-items:flex-start;max-width:100%}
.wb-heat-dows{display:grid;grid-template-rows:repeat(7,var(--wb-cell-size));gap:var(--wb-cell-gap);
  flex:0 0 auto;padding-top:var(--wb-month-h)}
.wb-heat-dows span{display:flex;align-items:center;font-size:9.5px;font-weight:700;color:var(--wb-muted);line-height:1;height:var(--wb-cell-size)}

.wb-heat-right{display:flex;flex-direction:column;gap:4px;min-width:0;overflow-x:auto;padding-bottom:2px}

/* 月份标签：横向与每周列对齐 */
.wb-heat-months{display:grid;gap:var(--wb-cell-gap);height:var(--wb-month-h);grid-auto-flow:column;
  grid-auto-columns:var(--wb-cell-size)}
.wb-heat-month{font-size:9.5px;font-weight:700;color:var(--wb-muted);white-space:nowrap;overflow:visible;line-height:1}

/* 网格：按列填充，每列 7 天，格子固定尺寸 */
.wb-heat-grid{display:grid;gap:var(--wb-cell-gap);grid-auto-flow:column;
  grid-template-rows:repeat(7,var(--wb-cell-size))}
.wb-heat-cell{width:var(--wb-cell-size);height:var(--wb-cell-size);border-radius:var(--wb-cell-radius);
  border:1px solid transparent;padding:0;cursor:pointer;
  transition:transform .12s,box-shadow .12s,background .12s;background:var(--wb-dim)}
.wb-heat-cell:disabled{cursor:default;background:transparent;opacity:0;border-color:transparent}
.wb-heat-cell.is-hover{box-shadow:0 0 0 2px var(--wb-gold);transform:scale(1.25);z-index:3;position:relative}
.wb-heat-cell.is-today{box-shadow:0 0 0 1.5px var(--wb-ink)}
.wb-heat-cell.is-out{background:transparent;opacity:0;border-color:transparent}
.wb-heat-cell.is-weekend{background:#232529}
.wb-heat-cell.is-holiday{background:#2E2716}
.wb-heat-cell.is-empty{background:var(--wb-dim)}
.wb-heat-cell.is-l0{background:#3A3220}
.wb-heat-cell.is-l1{background:#6B5720}
.wb-heat-cell.is-l2{background:#9A7B22}
.wb-heat-cell.is-l3{background:#BE9A25}
.wb-heat-cell.is-l4{background:var(--wb-gold);box-shadow:0 0 8px rgba(201,162,39,.35)}

/* 尺寸变量：年模式格子大，月模式格子同样大小但列少，整体居中不拉伸 */
.wb-heat-card{--wb-cell-size:12px;--wb-cell-gap:3px;--wb-cell-radius:3px;--wb-month-h:14px}
.wb-heat-card.is-month{--wb-cell-size:16px;--wb-cell-gap:4px;--wb-cell-radius:4px}

.wb-heat-foot{width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:12px;flex-wrap:wrap}
.wb-heat-tip{font-size:12px;color:var(--wb-muted);font-weight:600;min-height:17px}
.wb-heat-legend{display:flex;align-items:center;gap:5px;font-size:10.5px;color:var(--wb-muted);font-weight:600}
.wb-heat-sw{width:12px;height:12px;border-radius:2px;display:inline-block}
.wb-heat-sw.is-l0{background:#3A3220}
.wb-heat-sw.is-l1{background:#6B5720}
.wb-heat-sw.is-l2{background:#9A7B22}
.wb-heat-sw.is-l3{background:#BE9A25}
.wb-heat-sw.is-l4{background:var(--wb-gold)}
}
@media (max-width:1080px){
  .wb-grid{grid-template-columns:minmax(0,1fr)}
  .wb-right{position:static}
}
`

    function ensureStyles() {
      if (document.getElementById(STYLE_ID)) return () => {}
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = CSS
      document.head.appendChild(style)
      return () => {
        if (style.parentNode === document.head) style.remove()
      }
    }

    /* ------------------------------- 侧栏图标 ------------------------------ */

    function SidebarIcon(props) {
      const size = props && typeof props.size === 'number' ? props.size : 18
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        'aria-hidden': 'true', focusable: 'false', style: { display: 'block' },
      },
      h('rect', { x: 3.75, y: 4.75, width: 16.5, height: 15.5, rx: 3, stroke: 'currentColor', strokeWidth: 1.7 }),
      h('path', { d: 'M3.75 9.4h16.5', stroke: 'currentColor', strokeWidth: 1.7 }),
      h('path', { d: 'M8.4 13.4h5.2M8.4 16.6h8.2', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' }))
    }

    /* ------------------------------- 插件入口 ------------------------------ */

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'personal-workbench: dictionaries')
      const t = ctx.locale.bind(NS)
      WorkbenchPage.runtime = { t, back: () => {} }
      ctx.effect(() => ensureStyles(), 'personal-workbench: styles')
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        locale: NS,
      }, WorkbenchPage))
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 6,
        locale: NS,
        label: () => t('panel'),
      }, SidebarIcon))
    }

    return { apply, inject: ['slots', 'locale', 'layout'] }
  },
})
