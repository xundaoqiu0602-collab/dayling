import { Backup } from './ExportCenter'
import { studied } from '../lib/exports'
import { extraSummary, mainStatus } from '../lib/training'
import { adapt } from '../lib/adaptiveListening'
import Install from './Install'
import { useState } from 'react'
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Download,
  Headphones,
  NotebookPen,
} from 'lucide-react'
import { asDate, today, type Progress, type UserData } from '../lib/storage'
import { dueCards, identity, type Grade, type Review } from '../lib/fsrs'
import { levels, rates, type Level, type IndexEntry } from '../lib/types'
import { GradeButtons } from './Practice'
import AudioPlayer from './AudioPlayer'

export function cover(theme: string) {
  if (/食物|公园/.test(theme)) return './25.webp'
  if (/通勤|交通/.test(theme)) return './26.webp'
  return './24.webp'
}

export function Archive({
  entries,
  user,
  selected,
}: {
  entries: IndexEntry[]
  user: UserData
  selected: string
}) {
  const [query, filter] = useState('')
  const current = today()
  const [scope, setScope] = useState(0)
  const future = entries.filter((e) => e.date > current)
  const recent = entries.filter((e) => e.date <= current).reverse()
  const results = (
    scope === 2
      ? future
      : scope === 1
        ? entries.filter((e) => studied(user.days[e.date])).reverse()
        : [...recent, ...future]
  ).filter((x) =>
    [x.date, x.theme, x.title, user.days[x.date]?.notes || '']
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  )
  return (
    <div className="narrow stack">
      <div className="row">
        <h1>学习日历</h1>
        <span className="muted">{entries.length} 天课程</span>
      </div>
      <input
        type="search"
        aria-label="搜索归档"
        placeholder="搜索日期、主题或笔记"
        value={query}
        onChange={(e) => filter(e.target.value)}
      />
      <div className="seg" role="group" aria-label="课程范围">
        {['全部课程', '已学课程', '提前学 · ' + future.length].map((label, i) => (
          <button key={i} aria-pressed={scope === i} onClick={() => setScope(i)}>
            {label}
          </button>
        ))}
      </div>
      {results.map((x) => {
        const p = user.days[x.date]
        const d = asDate(x.date)
        return (
          <a
            className="panel archive"
            key={x.date}
            href={'#day/' + x.date}
            aria-current={x.date === selected ? 'date' : undefined}
          >
            <div className={'date-tile ' + (x.date > current ? 'future' : '')} aria-label={x.date}>
              <span>{d.getMonth() + 1} 月</span>
              <strong>{x.date.slice(-2)}</strong>
              <small>星期{'日一二三四五六'[d.getDay()]}</small>
            </div>
            <div className="grow min-w-0">
              <div className="muted">
                {x.date}
                {x.date === current ? ' · 今天' : x.date > current ? ' · 可预习' : ''}
              </div>
              <h2>{x.theme}</h2>
              <p className="archive-status">
                主线 {p ? mainStatus(p).filter(Boolean).length : 0}/5 · 加练 {extraSummary(p)}
              </p>
              <div className="flex items-center gap-2">
                <span className="tag">{x.recommendedLevel}</span>
                {p?.notes.trim() && <span className="muted truncate">{p.notes}</span>}
                {!p?.notes.trim() && <span className="muted truncate">{x.title}</span>}
              </div>
            </div>
            <ChevronRight />
          </a>
        )
      })}
      {!results.length && <p className="muted">没有匹配的课程</p>}
    </div>
  )
}

export function Notes({
  p,
  edit,
  full = false,
}: {
  p: Progress
  edit: (patch: Partial<Progress>) => void
  full?: boolean
}) {
  return (
    <div className="panel notes stack">
      <div className="row">
        <h2>
          <NotebookPen />
          学习笔记
        </h2>
        {!full && (
          <a className="link" href="#notes">
            展开 <ChevronRight />
          </a>
        )}
      </div>
      <textarea
        aria-label="学习笔记"
        rows={full ? 14 : 3}
        placeholder="记下生词、表达替换或错题心得…"
        value={p.notes}
        onChange={(e) => edit({ notes: e.target.value })}
      />
      <div className="row muted">
        <span>自动保存到本机</span>
        <span>{p.notes.length} 字</span>
      </div>
    </div>
  )
}

function Flashcard({ r, grade }: { r: Review; grade: (g: Grade) => void }) {
  const [show, flip] = useState(false)
  const [rate, setRate] = useState(1)
  return (
    <section className="panel practice">
      <div className="row">
        <span className="tag">{r.kind}</span>
        <a className="link" href={'#day/' + r.date}>
          <CalendarDays />
          {r.date}
        </a>
      </div>
      {r.kind === '错句' ? (
        <>
          <h2>再听一遍，试着复述整句</h2>
          <AudioPlayer text={r.front} rate={rate} audio={r.audio} onRate={setRate} />
        </>
      ) : (
        <p className="english question">{r.front}</p>
      )}
      {!show ? (
        <button className="primary" onClick={() => flip(true)}>
          查看答案
        </button>
      ) : (
        <>
          <div className="callout">
            {r.kind === '错句' && <p className="english">{r.front}</p>}
            <p>{r.back}</p>
            <p className="english">{r.example}</p>
          </div>
          <p className="muted">根据这次回忆的情况评分</p>
          <GradeButtons onGrade={grade} />
        </>
      )}
    </section>
  )
}

export function Reviews({
  user,
  now,
  grade,
}: {
  user: UserData
  now: number
  grade: (r: Review, g: Grade) => void
}) {
  const due = dueCards(user.deck, now)
  const [kind, select] = useState('全部')
  const items = due.filter((x) => kind === '全部' || x.kind === kind)
  const upcoming = user.deck.filter((x) => x.card.due > now).sort((a, b) => a.card.due - b.card.due)
  const r = items[0]
  return (
    <div className="narrow stack">
      <div className="row">
        <h1>到期复习</h1>
        <span className="muted">待复习 {due.length} 张</span>
      </div>
      <div className="seg">
        {['全部', '短语', '单词', '错句'].map((t) => (
          <button key={t} aria-pressed={kind === t} onClick={() => select(t)}>
            {t}
          </button>
        ))}
      </div>
      {r ? (
        <Flashcard key={identity(r)} r={r} grade={(g) => grade(r, g)} />
      ) : (
        <section className="panel practice text-center">
          <CheckCircle2 className="mx-auto text-emerald-700" size={40} />
          <h2>{due.length ? '这一类已复习完' : '当前没有到期卡片'}</h2>
          <p className="muted">
            给单词或短语评分后，FSRS 会安排下次复习。听错的句子会直接加入复听。
          </p>
          {due.length ? (
            <button className="primary" onClick={() => select('全部')}>
              查看全部
            </button>
          ) : (
            <a className="primary" href="#phrases">
              练习高频短语
              <ArrowRight />
            </a>
          )}
        </section>
      )}
      {!!upcoming.length && (
        <section className="panel practice">
          <h2>接下来的复习</h2>
          {upcoming.map((x) => (
            <div className="row" key={identity(x)}>
              <span className="truncate">{x.kind === '错句' ? '错句 · ' + x.date : x.front}</span>
              <span className="muted shrink-0">
                {new Date(x.card.due).toLocaleString('zh-CN', {
                  month: 'numeric',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}

export function Settings({
  user,
  save,
  offline,
  fallback,
}: {
  user: UserData
  save: (s: UserData, importing?: boolean) => boolean
  offline: string
  fallback: Level
}) {
  const stats = user.history.length ? adapt(user.history) : null
  const attempts = Object.values(user.days).flatMap((p) => [
    ...p.attempts,
    ...(p.extra ?? []).flatMap((x) => (x.attempt ? [x.attempt] : [])),
  ])
  const correct = attempts.length
    ? Math.round((100 * attempts.reduce((sum, a) => sum + a.accuracy, 0)) / attempts.length) + '%'
    : '—'
  const counts = [
    ['已学课程', Object.values(user.days).filter(studied).length],
    ['听写正确率', correct],
    ['复习卡片', user.deck.length],
    ['今天复习', user.reviews[today()] || 0],
  ]
  return (
    <div className="narrow stack">
      <h1>统计与设置</h1>
      <div className="panel counts">
        {counts.map(([label, value]) => (
          <div key={label}>
            <b>{value}</b>
            <p className="muted">{label}</p>
          </div>
        ))}
      </div>
      <section className="panel practice">
        <h2>
          <Headphones />
          听力设置
        </h2>
        <div className="callout">
          <div className="row">
            <h3>当前档位 · {user.nextLevel ?? fallback}</h3>
            <span className="tag">
              {stats ? stats.action : user.nextLevel ? '手动选择' : '随课程推荐'}
            </span>
          </div>
          {stats ? (
            <>
              <div className="history-grid">
                <div>
                  <strong>{Number((stats.mean * 100).toFixed(1))}%</strong>平均正确率
                </div>
                <div>
                  <strong>{Number(stats.repeats.toFixed(1))} 次</strong>平均重播
                </div>
                <div>
                  <strong>
                    {stats.peeks} / {user.history.length}
                  </strong>
                  提前看原文
                </div>
              </div>
              <p className="muted">
                {stats.baseLevel} → {stats.level}　{stats.reason}
              </p>
            </>
          ) : (
            <p className="muted">暂无用于调档的记录，完成 3 次听写后开始自动调整。</p>
          )}
        </div>
        <div className="row">
          <p>选择起始难度</p>
          <span className="muted">按最近 3 次练习调整</span>
        </div>
        <div className="seg">
          {[null, ...levels].map((x) => (
            <button
              key={x || 'default'}
              aria-pressed={user.nextLevel === x}
              onClick={() => save({ ...user, nextLevel: x, history: [] })}
            >
              {x || '随课'}
            </button>
          ))}
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={!!user.includeExtras}
            onChange={(e) => save({ ...user, includeExtras: e.target.checked })}
          />
          加练成绩计入自适应听力升降级
        </label>
        <p className="muted">只影响之后提交的加练听写。跟读和短语始终单独记录。</p>
        <p>播放速度</p>
        <div className="seg">
          {rates.map((x) => (
            <button
              key={x}
              aria-pressed={x === user.rate}
              onClick={() => save({ ...user, rate: x })}
            >
              {x}×
            </button>
          ))}
        </div>
        <p className="muted">
          最近 3 次平均正确率达到 85% 且平均重播不超过 1 次，升一级。低于 60% 或至少 2
          次提前看原文，降一级。手动重设难度会清空这组统计，保留听写记录。
        </p>
      </section>
      <Install />
      <section className="panel practice">
        <h2>离线与导出</h2>
        <p className="muted">{offline}</p>
        <a className="secondary" href="#export">
          <Download />
          导出与备份中心
        </a>
      </section>
      <Backup user={user} save={save} />
    </div>
  )
}
