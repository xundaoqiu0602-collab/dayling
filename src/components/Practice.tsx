import { useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clipboard,
  Eye,
  EyeOff,
  RotateCcw,
} from 'lucide-react'
import { levels, type Day, type Level } from '../lib/types'
import { accuracy, adapt, compare, words, type Attempt } from '../lib/adaptiveListening'
import { type Progress, type UserData } from '../lib/storage'
import { choices, identity, type Grade, type Material } from '../lib/fsrs'
import { correctionPrompt } from '../lib/exports'
import AudioPlayer from './AudioPlayer'
import Recorder from './Recorder'

export type Props = {
  day: Day
  p: Progress
  user: UserData
  edit: (patch: Partial<Progress>, extra?: Partial<UserData>) => void
  changeRate: (r: number) => void
  submit: (a: Attempt, item: Material) => void
  grade: (item: Material, grade: Grade) => void
  level: Level
  select: (l: Level) => void
}

function LevelPicker({ level, select }: { level: Level; select: (l: Level) => void }) {
  return (
    <div className="seg" role="group" aria-label="选择难度">
      {levels.map((l) => (
        <button key={l} aria-pressed={level === l} onClick={() => select(l)}>
          {l}
        </button>
      ))}
    </div>
  )
}

function Solution({ sample, title = '参考表达' }: { sample: string; title?: string }) {
  return (
    <details className="solution">
      <summary>{title}</summary>
      <p className="english">{sample}</p>
    </details>
  )
}

export function Listening(props: Props) {
  const { day, user, level, select, p, changeRate, submit } = props
  const [index, setIndex] = useState(0)
  const group = day.listening.filter((x) => x.level === level)
  const s = group[index] ?? group[0]
  const [mode, setMode] = useState<Attempt['mode']>('整句')
  const [plays, setPlays] = useState(0)
  const [peek, setPeek] = useState(false)
  const [peeked, setPeeked] = useState(false)
  const [answer, setAnswer] = useState('')
  const [result, setResult] = useState<Attempt>()
  const [round, setRound] = useState(0)
  const stats = result && user.history.length ? adapt(user.history) : undefined
  const replays = Math.max(plays - 1, 0)
  const reference = mode === '整句' ? s.text : s.keywords.join(' ')
  function reset(l: Level, pos = l === level ? index : 0) {
    setIndex(pos)
    setPlays(0)
    setPeek(false)
    setPeeked(false)
    setAnswer('')
    setResult(undefined)
    setRound(round + 1)
    select(l)
  }
  function check() {
    const a = {
      text: s.text,
      level,
      accuracy: accuracy(reference, answer),
      mode,
      replays,
      peeked,
      answer,
      rate: user.rate,
    }
    submit(a, {
      kind: '错句',
      date: day.date,
      front: s.text,
      back: s.zh,
      example: s.keywords.join(' · '),
      audio: s.audio,
    })
    setResult(a)
  }
  return (
    <>
      <section className="panel practice">
        <div className="row">
          <h2>分级精听</h2>
          <span className="muted">
            {words(s.text).length} 词 · 重播 {replays} 次
          </span>
        </div>
        <LevelPicker
          level={level}
          select={(l) => {
            if (l !== level) reset(l)
          }}
        />
        {group.length > 1 && (
          <div className="seg">
            {group.map((_, i) => (
              <button
                key={i}
                aria-pressed={index === i}
                onClick={() => {
                  if (i !== index) reset(level, i)
                }}
              >
                第 {i + 1} 句
              </button>
            ))}
          </div>
        )}
        <AudioPlayer
          key={round}
          text={s.text}
          audio={s.audio}
          rate={user.rate}
          onRate={changeRate}
          onPlay={() => {
            if (!result) setPlays((n) => n + 1)
          }}
        />
        {!result && (
          <div className="row wrap">
            <div className="tabs">
              {(['整句', '填空'] as const).map((m) => (
                <button
                  key={m}
                  aria-pressed={m === mode}
                  onClick={() => {
                    if (m !== mode) {
                      setMode(m)
                      setAnswer('')
                    }
                  }}
                >
                  {m === '整句' ? '整句听写' : '关键词填空'}
                </button>
              ))}
            </div>
            <button
              className="link"
              onClick={() => {
                setPeek(!peek)
                setPeeked(true)
              }}
            >
              {peek ? <EyeOff /> : <Eye />}
              {peek ? '隐藏原文' : '看原文'}
            </button>
          </div>
        )}
        {mode === '填空' && !result && !peek && (
          <p className="english callout">
            {s.keywords.reduce(
              (t, w) =>
                t.replace(new RegExp(w.replace(/[.*+?^$()|[\]\\]/g, '\\$&'), 'i'), '______'),
              s.text,
            )}
          </p>
        )}
        {(peek || result) && (
          <div className="callout">
            <p className="english">{s.text}</p>
            <p>{s.zh}</p>
            <div className="tags">
              {s.keywords.map((x) => (
                <span key={x}>{x}</span>
              ))}
            </div>
          </div>
        )}
        {!result ? (
          <>
            <textarea
              lang="en"
              autoCapitalize="off"
              autoCorrect="off"
              maxLength={1500}
              spellCheck={false}
              rows={3}
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              aria-label="听写答案"
              placeholder={
                mode === '整句' ? '输入听到的英文句子…' : '按顺序输入空缺的词块，用逗号分开…'
              }
            />
            <button className="primary" disabled={!answer.trim() || !plays} onClick={check}>
              {plays ? '提交听写' : '请先播放音频'}
            </button>
          </>
        ) : (
          stats && (
            <div aria-live="polite" className="stack">
              <div className="row">
                <h2>正确率 {Math.round(result.accuracy * 100)}%</h2>
                <span className="tag">{stats.recheck ? '已加入复听' : '独立听写正确'}</span>
              </div>
              <div>
                <p className="muted">
                  {result.accuracy === 1 ? '你的答案' : '听写对照 · 删除线为误听，下划线为订正'}
                </p>
                <p className="english">
                  {result.accuracy === 1
                    ? result.answer
                    : compare(reference, result.answer).edits.map(({ got, expected }, i) => (
                        <span key={i}>
                          {got === expected ? (
                            got
                          ) : (
                            <>
                              {got && <del>{got}</del>} {expected && <ins>{expected}</ins>}
                            </>
                          )}{' '}
                        </span>
                      ))}
                </p>
              </div>
              {s.structure && (
                <p className="muted">
                  {s.structure}
                  {s.newWords &&
                    ' · 预估生词率 ' +
                      Math.round((100 * s.newWords.length) / words(s.text).length) +
                      '%'}{' '}
                  {!!s.newWords?.length && '（' + s.newWords.join(', ') + '）'}
                </p>
              )}
              <p className="muted">
                {user.history.length < 3
                  ? '已记录 ' + user.history.length + '/3 次练习'
                  : '最近 3 次平均正确率 ' + Math.round(stats.mean * 100) + '%'}{' '}
                · 下次推荐 {stats.level}。{stats.reason}
              </p>
              <div className="flex flex-wrap gap-2">
                <button className="secondary grow" onClick={() => reset(level)}>
                  <RotateCcw />
                  再听一次
                </button>
                {stats.level !== level && (
                  <button className="primary grow" onClick={() => reset(stats.level)}>
                    试试 {stats.level}
                    <ArrowRight />
                  </button>
                )}
              </div>
            </div>
          )
        )}
      </section>
      {p.attempts.length > 0 && (
        <details className="solution panel">
          <summary>本课听写记录 · {p.attempts.length}</summary>
          {p.attempts
            .slice()
            .reverse()
            .map((a, i) => (
              <div className="attempt" key={i}>
                <b>
                  {a.level} · {Math.round(a.accuracy * 100)}% · {a.mode}
                </b>
                <p>{a.text}</p>
                <p className="muted">
                  {a.answer} · 重播 {a.replays} 次{a.peeked ? ' · 看过原文' : ''}
                </p>
              </div>
            ))}
        </details>
      )}
    </>
  )
}

export function GradeButtons({ onGrade }: { onGrade: (g: Grade) => void }) {
  return (
    <div className="grade">
      {choices.map(([rating, label]) => (
        <button key={label} onClick={() => onGrade(rating)}>
          {label}
        </button>
      ))}
    </div>
  )
}

export function StudyCards({ day, p, grade, user }: Props) {
  const items = day.vocab
  const front = (x: (typeof items)[number]) => x.word
  const first = items.findIndex((x) => !p.learned.includes(front(x)))
  const [at, setAt] = useState(first < 0 ? 0 : first)
  const [open, reveal] = useState(false)
  const [mode, setMode] = useState(0)
  const [answer, write] = useState('')
  const [graded, setGraded] = useState(false)
  const x = items[at],
    term = front(x)
  const prompt =
    mode === 2
      ? term
      : mode === 1
        ? x.meaning
        : x.example.replace(new RegExp(term.replace(/[.*+?^$()|[\]\\]/g, '\\$&'), 'i'), '______')
  const item: Material = {
    date: day.date,
    kind: '单词',
    front: term,
    back: x.meaning,
    example: x.example,
    audio: null,
  }
  const next = user.deck.find((r) => identity(r) === identity(item))?.card.due
  function show(n: number) {
    setAt(n)
    reveal(false)
    setGraded(false)
    write('')
  }
  const missing = items.findIndex((t) => !p.learned.includes(front(t)))
  return (
    <section className="panel practice">
      <div className="row">
        <h2>{x.source}</h2>
        <span className="muted">
          已学 {items.filter((t) => p.learned.includes(front(t))).length} / {items.length}
        </span>
      </div>
      <div className="seg">
        {['语境填空', '中译英', '英译中'].map((m, i) => (
          <button
            key={m}
            aria-pressed={i === mode}
            onClick={() => {
              show(at)
              setMode(i)
            }}
          >
            {m}
          </button>
        ))}
      </div>
      <p className="english question">{prompt}</p>
      {!open ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            reveal(true)
          }}
        >
          <input
            value={answer}
            onChange={(e) => write(e.target.value)}
            placeholder="试着回忆，也可直接查看答案"
            aria-label="我的答案"
            autoComplete="off"
          />
          <button type="submit" className="primary">
            查看答案
          </button>
        </form>
      ) : (
        <>
          <div className="callout">
            <h2 className="english">
              {term} <span className="muted">{x.phonetic}</span>
            </h2>
            <p>{x.meaning}</p>
            <p className="english">{x.example}</p>
            {!x.family && !x.contrast && <p className="muted">{x.collocations.join(' · ')}</p>}
          </div>
          {x.family?.length || x.contrast ? (
            <details className="solution">
              <summary>词族、搭配与辨析</summary>
              {x.family?.length && <p>词族与相关词　{x.family.join(' / ')}</p>}
              <p>常用搭配　{x.collocations.join(' / ')}</p>
              {x.contrast && <p>{x.contrast}</p>}
            </details>
          ) : null}
          {answer && (
            <p>
              我的答案 · {answer}{' '}
              {mode !== 2 && (accuracy(term, answer) === 1 ? '✓' : '（请对照词形）')}
            </p>
          )}
          {graded ? (
            <>
              {next && (
                <p className="muted">
                  下次复习 ·{' '}
                  {new Date(next).toLocaleString('zh-CN', {
                    month: 'numeric',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
              )}
              {missing >= 0 ? (
                <button className="primary" onClick={() => show(missing)}>
                  继续学习 <ArrowRight />
                </button>
              ) : (
                <p className="tag">本组已完成，已安排间隔复习</p>
              )}
            </>
          ) : (
            <>
              <p className="muted">根据回忆情况评分，安排下次复习</p>
              <GradeButtons
                onGrade={(g) => {
                  grade(item, g)
                  setGraded(true)
                }}
              />
            </>
          )}
        </>
      )}
      <div className="row">
        <button className="link" disabled={at === 0} onClick={() => show(at - 1)}>
          <ChevronLeft />
          上一张
        </button>
        <span>
          {at + 1} / {items.length}
        </span>
        <button className="link" disabled={at === items.length - 1} onClick={() => show(at + 1)}>
          下一张
          <ChevronRight />
        </button>
      </div>
    </section>
  )
}

export function Prompt({ text, disabled }: { text: string; disabled: boolean }) {
  const [status, set] = useState('')
  return (
    <>
      <button
        className="secondary"
        disabled={disabled}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text)
            set('已复制，可粘贴给 AI 批改')
          } catch {
            set('请长按下方文本，全选并复制')
          }
          setTimeout(() => set((s) => (s.startsWith('已') ? '' : s)), 3500)
        }}
      >
        <Clipboard />
        复制待批改 Prompt
      </button>
      {status && (
        <p role="status" className="muted">
          {status}
        </p>
      )}
      {status.startsWith('请') && (
        <textarea readOnly value={text} rows={5} onFocus={(e) => e.target.select()} />
      )}
    </>
  )
}

function Targets({
  targets,
  text,
  insert,
}: {
  targets: string[]
  text: string
  insert?: (t: string) => void
}) {
  return (
    <div className="tags">
      {targets.map((t) => {
        const used = (' ' + words(text).join(' ') + ' ').includes(' ' + words(t).join(' ') + ' ')
        if (insert)
          return (
            <button key={t} className={used ? 'used' : ''} onClick={() => insert(t)}>
              {used && <Check size={15} />}
              {t}
            </button>
          )
        return (
          <span key={t} className={used ? 'used' : ''}>
            {used && <Check size={15} />}
            {t}
          </span>
        )
      })}
    </div>
  )
}

export function Speaking({ day, level, select, p, user, changeRate, edit }: Props) {
  const group = day.listening.filter((x) => x.level === level)
  const [chosen, setChosen] = useState(p.attempts.at(-1)?.text)
  const s = group.find((x) => x.text === chosen) ?? group[0]
  const card = day.speaking
  const prompt = correctionPrompt(day, p, 'speaking')
  return (
    <>
      <section className="panel practice">
        <h2>单句影子跟读</h2>
        <LevelPicker level={level} select={select} />
        {group.length > 1 && (
          <div className="seg">
            {group.map((x, i) => (
              <button key={i} aria-pressed={s.text === x.text} onClick={() => setChosen(x.text)}>
                第 {i + 1} 句
              </button>
            ))}
          </div>
        )}
        <p className="english">{s.text}</p>
        <p className="muted">{s.zh}</p>
        <AudioPlayer text={s.text} audio={s.audio} rate={user.rate} onRate={changeRate} />
        <hr />
        <Recorder onRecorded={() => edit({ recorded: true })} />
      </section>
      <section className="panel practice">
        <h2>IELTS Speaking · Part {card.part}</h2>
        <p className="english">{card.topic}</p>
        <ol className="list-decimal pl-6">
          {card.points.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ol>
        <Targets targets={card.chunks} text={p.transcript} />
        <Solution sample={card.sample} />
        <textarea
          rows={5}
          aria-label="口语转写稿"
          placeholder="粘贴或手动输入转写稿，自查词块使用情况…"
          value={p.transcript}
          onChange={(e) => edit({ transcript: e.target.value })}
        />
        <Prompt text={prompt} disabled={!p.transcript.trim()} />
      </section>
    </>
  )
}

export function Writing({ day, p, edit }: Props) {
  const writer = useRef<HTMLTextAreaElement>(null)
  function insert(t: string) {
    const area = writer.current!
    const left = p.writing.slice(0, area.selectionStart)
    const right = p.writing.slice(area.selectionEnd)
    const prefix = left + (/\S$/.test(left) ? ' ' : '') + t
    edit({ writing: prefix + (/^[\w]/.test(right) ? ' ' : '') + right })
    area.focus()
    requestAnimationFrame(() => area.setSelectionRange(prefix.length, prefix.length))
  }
  const w = day.writing
  const prompt = correctionPrompt(day, p, 'writing')
  return (
    <section className="panel practice">
      <h2>写作任务</h2>
      <p>{w.task}</p>
      <p className="muted">把刚预热的 3 个表达用进段落里。点词块插入，匹配原形后自动打勾。</p>
      <Targets targets={w.targets} text={p.writing} insert={insert} />
      <textarea
        ref={writer}
        lang="en"
        rows={7}
        aria-label="我的写作"
        value={p.writing}
        placeholder="Write your answer here…"
        onChange={(e) => edit({ writing: e.target.value })}
      />
      <div className="row">
        <h3>自检清单</h3>
        <span className="muted">{words(p.writing).length} 词</span>
      </div>
      <div>
        {w.checklist.map((c, i) => (
          <label key={c} className="check">
            <input
              type="checkbox"
              checked={p.checks.includes(i)}
              onChange={(e) =>
                edit({
                  checks: e.target.checked ? [...p.checks, i] : p.checks.filter((j) => j !== i),
                })
              }
            />
            {c}
          </label>
        ))}
      </div>
      <Solution sample={w.sample} title="对照参考范文" />
      <Prompt text={prompt} disabled={!p.writing.trim()} />
    </section>
  )
}
