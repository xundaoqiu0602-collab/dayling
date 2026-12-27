import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChartColumn,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Download,
  Headphones,
  House,
  Layers3,
  Mic,
  PenLine,
  Play,
  CirclePlus,
} from 'lucide-react'
import { extraSummary, mainStatus } from '../lib/training'
import type { Day, Level } from '../lib/types'
import { asDate, today, type Progress } from '../lib/storage'
import { cover, Notes } from './Pages'

const nav = [
  ['day', House, '今日学习'],
  ['archive', CalendarDays, '学习日历'],
  ['review', Layers3, '到期复习'],
  ['settings', ChartColumn, '统计设置'],
] as const
export const tasks = [
  ['phrases', Layers3, '词块与短语预热', '', 5],
  ['listening', Headphones, '听力精练', '整句听写与关键词填空', 5],
  ['speaking', Mic, '口语跟读', '影子跟读与话题表达', 5],
  ['writing', PenLine, '写作微练习', '用 3 个目标词块完成写作', 7],
  ['quiz', BookOpen, '闭卷填空自测', '回忆本课词块与核心词', 3],
] as const

export function Header({ page, count }: { page: string; count: number }) {
  return (
    <header>
      <div className="shell top">
        <a href="#day" className="brand">
          <img alt="" src="./logo.svg" />
          Dayling
        </a>
        <nav aria-label="主导航">
          {nav.map(([id, Icon, name]) => (
            <a
              key={id}
              href={'#' + id}
              aria-current={
                id === page || (id === 'day' && !nav.some((n) => n[0] === page))
                  ? 'page'
                  : undefined
              }
            >
              <Icon size={20} />
              {name}
              {id === 'review' && count > 0 && <i>{count}</i>}
            </a>
          ))}
        </nav>
        <a className="export" href="#export">
          <Download size={17} />
          导出与备份
        </a>
      </div>
    </header>
  )
}

function ReviewArt() {
  return (
    <svg className="review-art" viewBox="0 0 130 98" fill="none" aria-hidden="true">
      <g strokeWidth="1.6" strokeLinejoin="round">
        <rect
          transform="rotate(-15 52 47)"
          x="18"
          y="19"
          width="70"
          height="52"
          rx="7"
          fill="#98c6a1"
          stroke="#357659"
        />
        <rect
          transform="rotate(-6 56 50)"
          x="23"
          y="22"
          width="70"
          height="52"
          rx="7"
          fill="#f7cc75"
          stroke="#9b7d43"
        />
        <g transform="rotate(10 72 56)">
          <rect x="36" y="30" width="73" height="53" rx="7" fill="#e0ead6" stroke="#317b58" />
          <rect x="36" y="27" width="73" height="53" rx="7" fill="#fffef4" stroke="#317b58" />
          <text
            fontFamily="Georgia,serif"
            x="46"
            y="62"
            fontSize="27"
            fontWeight="bold"
            fill="#25624c"
          >
            Aa
          </text>
          <path
            d="M84 49H99 M84 56H96 M84 63H93"
            stroke="#92b99a"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </g>
        <path
          d="m101 6 2.6 7.6L111 16l-7.4 2.4L101 26l-2.6-7.6L91 16l7.4-2.4ZM11 65l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"
          fill="#ffba42"
          stroke="#ffba42"
        />
        <path
          d="M116 20v9m-4.5-4.5h9M20 9l6 8M9 19l8 4"
          stroke="#539879"
          strokeLinecap="round"
          strokeWidth="2.4"
        />
      </g>
    </svg>
  )
}

export function Dashboard({
  day,
  p,
  due,
  level,
  edit,
}: {
  day: Day
  p: Progress
  due: number
  level: Level
  edit: (patch: Partial<Progress>) => void
}) {
  const complete = mainStatus(p, day)
  const n = complete.filter(Boolean).length
  const target = tasks[complete.indexOf(false)] ?? tasks[0]
  const d = asDate(day.date)
  return (
    <>
      <section className="hero" style={{ backgroundImage: 'url("' + cover(day.theme) + '")' }}>
        <div className="hero-copy">
          <a className="hero-date" href="#archive">
            <CalendarDays size={17} />
            {d.getFullYear()}年{d.getMonth() + 1}月{d.getDate()}日 <span /> 星期
            {'日一二三四五六'[d.getDay()]}
          </a>
          <h1>{day.theme}</h1>
          <p lang="en">{day.title}</p>
          <div className="flex items-center gap-4">
            <a href={n === 5 ? '#extra' : '#' + target[0]} className="primary start">
              <Play size={16} fill="currentColor" />
              {n === 5 ? '加练一组' : n ? '继续学习' : '开始学习'}
            </a>
            <span className="duration">
              <Clock3 size={16} />约 25 分钟
            </span>
          </div>
        </div>
      </section>
      <div className="dashboard">
        <section className="panel tasklist">
          <div className="row plan-head">
            <h2>{day.date === today() ? '今日训练' : '本课训练'}</h2>
            <div className="progress">
              <div>
                <i style={{ width: n * 20 + '%' }} />
              </div>
              <span>
                主线 <b>{n}</b>/5 · 加练 {extraSummary(p)}
              </span>
            </div>
          </div>
          {tasks.map(([id, Icon, title, desc, mins], i) => (
            <a key={id} href={'#' + id} className="task">
              <div className={'task-icon ' + id}>
                <Icon size={24} />
              </div>
              <div className="grow">
                <h3>
                  {title}
                  {i === 1 && <span className="level">{level}</span>}
                </h3>
                <p>{desc || day.phrases.length + ' 组搭配 · ' + day.vocab.length + ' 个核心词'}</p>
              </div>
              {complete[i] ? (
                <CheckCircle2 size={21} color="var(--green)" />
              ) : (
                <span>{mins} 分钟</span>
              )}
              <ChevronRight className="chev" size={18} />
            </a>
          ))}
          <a className="extra-launch" href="#extra">
            <CirclePlus size={20} />
            <b>{p.batch ? '继续加练' : '加练一组'}</b>
            <span>
              {p.batch
                ? p.batch.mode + ' · 已完成 ' + p.batch.cursor + '/' + p.batch.rows.length
                : '听写 / 跟读 / 短语'}
            </span>
            <ArrowRight size={17} />
          </a>
        </section>
        <a className="panel due" href="#review">
          <div>
            <h2>今日到期复习</h2>
            <p>
              <b>{due}</b> 张<span>待复习</span>
            </p>
            <div className="review-link">
              {due ? '开始复习' : '查看复习计划'}
              <ArrowRight size={17} />
            </div>
          </div>
          <ReviewArt />
        </a>
        <Notes p={p} edit={edit} />
      </div>
    </>
  )
}
