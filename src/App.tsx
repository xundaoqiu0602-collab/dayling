import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronRight, Download, LibraryBig, RefreshCw } from 'lucide-react'
import type { Day, IndexEntry, Level } from './lib/types'
import {
  blank,
  download,
  initial,
  key,
  markdown,
  restore,
  today,
  type Progress,
  type UserData,
} from './lib/storage'
import { adapt, type Attempt } from './lib/adaptiveListening'
import { dueCards, queue, rateCard, type Grade, type Material } from './lib/fsrs'
import { Archive, Notes, Reviews, Settings } from './components/Pages'
import { Dashboard, Header, tasks } from './components/Dashboard'
import ExportCenter from './components/ExportCenter'
import { Listening, Speaking, Writing } from './components/Practice'
import { Quiz, Warmup } from './components/Cards'
import ExtraPractice from './components/ExtraPractice'
import './components/training.css'

const slug = () => location.hash.slice(1).split('/')
const defaultDate = (entries: IndexEntry[]) =>
  entries.filter((x) => x.date <= today()).at(-1)?.date ?? entries[0].date

async function read<T>(path: string, signal: AbortSignal): Promise<T> {
  const res = await fetch('./data/' + path + '.json', { signal })
  if (!res.ok) throw Error('无法加载课程')
  return res.json()
}

function loadLocal() {
  try {
    const saved = localStorage.getItem(key)
    return { data: saved ? restore(saved) : initial(), locked: false }
  } catch {
    return { data: initial(), locked: true }
  }
}

export default function App() {
  const [entries, setEntries] = useState<IndexEntry[]>([])
  const [[page, requested], navigate] = useState(slug)
  const [lesson, setLesson] = useState<Day>()
  const [error, setError] = useState(false)
  const [{ data, locked }] = useState(loadLocal)
  const [user, setUser] = useState(data)
  const [block, setBlock] = useState(locked)
  const [failed, setFailed] = useState(false)
  const [offline, setOffline] = useState('离线包准备中…')
  const [waiting, setWaiting] = useState<ServiceWorker>()
  const [now, setNow] = useState(Date.now)
  const [manual, choose] = useState<Level>()
  const date = entries.length
    ? (entries.find((e) => e.date === requested)?.date ?? defaultDate(entries))
    : ''
  const current = lesson?.date === date ? lesson : undefined

  useEffect(() => {
    const controller = new AbortController()
    read<IndexEntry[]>('manifest', controller.signal)
      .then((list) => {
        if (!Array.isArray(list) || !list.length) throw Error()
        setEntries(list)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    if (!import.meta.env.PROD) setOffline('开发模式，生产构建启用离线缓存')
    else if ('serviceWorker' in navigator) {
      const registrationEvents = { signal: controller.signal }
      navigator.serviceWorker
        .register('./sw.js')
        .then((reg) => {
          const detect = () => {
            if (reg.waiting && navigator.serviceWorker.controller) setWaiting(reg.waiting)
          }
          const watch = () =>
            reg.installing?.addEventListener('statechange', detect, registrationEvents)
          detect()
          watch()
          reg.addEventListener('updatefound', watch, registrationEvents)
          let checked = Date.now()
          document.addEventListener(
            'visibilitychange',
            () => {
              detect()
              if (!document.hidden && navigator.onLine && Date.now() - checked > 3600000) {
                checked = Date.now()
                void reg.update().catch(() => {})
              }
            },
            registrationEvents,
          )
          return navigator.serviceWorker.ready
        })
        .then(() => setOffline('离线包已就绪，含最近 5 课与本地音频'))
        .catch(() => setOffline('离线包未安装，请联网刷新重试'))
    } else setOffline('当前连接不支持离线缓存，请使用 HTTPS')
    const tick = () => setNow(Date.now())
    const interval = setInterval(tick, 10000)
    const sync = (e: StorageEvent) => {
      if (e.key !== key) return
      const updated = loadLocal()
      if (!updated.locked) setUser(updated.data)
      setBlock(updated.locked)
    }
    window.addEventListener('storage', sync)
    window.addEventListener('focus', tick)
    return () => {
      controller.abort()
      clearInterval(interval)
      window.removeEventListener('storage', sync)
      window.removeEventListener('focus', tick)
    }
  }, [])
  useEffect(() => {
    // Preserve the selected lesson across deep links, back/forward and reload.
    const go = () => {
      const [id, d] = slug()
      if (date && id && id !== 'day' && !d) history.replaceState(null, '', '#' + id + '/' + date)
      navigate(slug())
      window.scrollTo(0, 0)
      setNow(Date.now())
      choose(undefined)
    }
    window.addEventListener('hashchange', go)
    return () => window.removeEventListener('hashchange', go)
  }, [date])
  useEffect(() => {
    if (!date) return
    const ctrl = new AbortController()
    setError(false)
    read<Day>('days/' + date, ctrl.signal)
      .then((d) => {
        if (d.date !== date) throw Error()
        if (!ctrl.signal.aborted) setLesson(d)
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setError(true)
      })
    return () => ctrl.abort()
  }, [date])

  if (error)
    return (
      <main className="narrow stack text-center">
        <h1>课程加载失败</h1>
        <p>这一天的课程可能尚未缓存，请联网重试。</p>
        {requested && (
          <a className="secondary" href="#day">
            返回今日
          </a>
        )}
        <button className="primary" onClick={() => location.reload()}>
          <RefreshCw />
          重新加载
        </button>
      </main>
    )
  if (!current)
    return (
      <main className="narrow text-center" role="status">
        正在打开课程…
      </main>
    )
  const day = current
  const p = user.days[date] ?? blank()
  const shadowLevel = page === 'speaking' ? p.attempts.at(-1)?.level : undefined
  const level = manual ?? shadowLevel ?? user.nextLevel ?? day.recommendedLevel
  const due = dueCards(user.deck, now).length
  const index = tasks.findIndex((t) => t[0] === (page === 'vocab' ? 'phrases' : page))
  function save(next: UserData, importing = false) {
    if (!block || importing) {
      try {
        localStorage.setItem(key, JSON.stringify(next))
        setFailed(false)
        setBlock(false)
      } catch {
        setFailed(true)
        if (importing) return false
      }
    }
    setUser(next)
    return !block || importing
  }
  function edit(patch: Partial<Progress>, extra: Partial<UserData> = {}) {
    if (extra.deck) setNow(Date.now())
    save({ ...user, ...extra, days: { ...user.days, [date]: { ...p, ...patch } } })
  }
  function grade(item: Material, g: Grade) {
    const deck = rateCard(user.deck, item, g)
    if (page === 'review') {
      save({
        ...user,
        deck,
        reviews: { ...user.reviews, [today()]: (user.reviews[today()] || 0) + 1 },
      })
      setNow(Date.now())
    } else {
      const learned = [...new Set([...p.learned, item.front])]
      const warmed = learned.filter((t) => day.phrases.some((x) => x.phrase === t))
      edit({ learned, warmed }, { deck })
    }
  }
  function submit(a: Attempt, item: Material) {
    const history = [...user.history, a].slice(-3)
    const decision = adapt(history)
    choose(a.level)
    const deck = decision.recheck ? queue(user.deck, item) : user.deck
    edit({ attempts: [...p.attempts, a] }, { history, deck, nextLevel: decision.level })
    setNow(Date.now())
  }
  const props = {
    day,
    p,
    user,
    level,
    select: choose,
    edit,
    grade,
    submit,
    changeRate: (rate: number) => save({ ...user, rate }),
  }
  const back = '#day/' + date
  const next = tasks[index + 1]
  const exportDay = () => download(date + '-' + day.theme + '.md', markdown(day, p))
  const content = () => {
    switch (page) {
      case 'archive':
        return <Archive entries={entries} selected={date} user={user} />
      case 'review':
        return <Reviews user={user} now={now} grade={grade} />
      case 'export':
        return <ExportCenter day={day} user={user} save={save} entries={entries} />
      case 'settings':
        return (
          <Settings user={user} save={save} offline={offline} fallback={day.recommendedLevel} />
        )
      case 'extra':
        return <ExtraPractice {...props} key={date} />
      case 'notes':
        return (
          <div className="narrow stack">
            <a className="link self-start" href={back}>
              <ArrowLeft />
              {date} · {day.theme}
            </a>
            <Notes p={p} edit={edit} full />
            <button className="secondary" onClick={exportDay}>
              <Download />
              导出当日 Markdown
            </button>
          </div>
        )
    }
    if (index === -1) return <Dashboard {...{ day, p, due, level, edit }} />
    return (
      <div className="narrow stack" key={date + page}>
        <div className="row">
          <a className="link" href={back}>
            <ArrowLeft />
            {day.theme} · {date.slice(5)}
          </a>
          <a className="link" href="#notes">
            学习笔记
            <ChevronRight />
          </a>
        </div>
        <div className="steps" role="navigation" aria-label="切换训练">
          {tasks.map(([id, Icon, title], i) => (
            <a
              key={id}
              href={'#' + id}
              aria-current={i === index ? 'step' : undefined}
              aria-label={title}
            >
              <Icon size={18} />
              {['预热', '精听', '跟读', '写作', '自测'][i]}
            </a>
          ))}
        </div>
        <div className="row">
          <h1>{tasks[index][2]}</h1>
          <span className="muted">{index + 1} / 5</span>
        </div>
        {page === 'listening' ? (
          <Listening {...props} />
        ) : page === 'speaking' ? (
          <Speaking {...props} />
        ) : page === 'writing' ? (
          <Writing {...props} />
        ) : page === 'quiz' ? (
          <Quiz {...props} />
        ) : (
          <Warmup {...props} vocab={page === 'vocab'} />
        )}
        <a className="secondary" href={next ? '#' + next[0] : '#extra'}>
          {next ? '下一项 · ' + next[2] : '加练一组'}
          <ArrowRight />
        </a>
      </div>
    )
  }
  return (
    <>
      <Header page={page || 'day'} count={due} />
      <main className="shell">
        {waiting && index === -1 && (
          <div className="callout row wrap mb-4">
            <p>新版课程或应用已下载，刷新即可使用。</p>
            <button
              className="primary"
              onClick={() => {
                if (waiting.state === 'activated' || waiting.state === 'redundant')
                  return location.reload()
                navigator.serviceWorker.addEventListener(
                  'controllerchange',
                  () => location.reload(),
                  { once: true },
                )
                waiting.postMessage('dayling-update')
              }}
            >
              <RefreshCw />
              刷新更新
            </button>
          </div>
        )}
        {(failed || block) && (
          <div role="alert" className="error">
            {block ? '本机数据读取失败，已暂停覆盖。' : '本机存储失败。'}请先导出 JSON
            备份，刷新后可能丢失新内容。
          </div>
        )}
        {content()}
        {!!day.sources?.length && !['archive', 'review', 'settings'].includes(page) && (
          <details className="solution panel narrow mt-5 text-sm break-words">
            <summary>课程来源与授权</summary>
            {day.sources.map((s, i) => (
              <div key={i} className="py-2">
                <a className="underline" href={s.url} target="_blank" rel="noreferrer">
                  {s.name}
                </a>{' '}
                · {s.author} · {s.license}
              </div>
            ))}
          </details>
        )}
      </main>
      <footer className="shell">
        <LibraryBig size={15} /> CET-6 &amp; IELTS <span /> Dayling 每日英语
      </footer>
    </>
  )
}
