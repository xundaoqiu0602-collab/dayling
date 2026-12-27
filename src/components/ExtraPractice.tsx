import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CloudDownload,
  Headphones,
  Layers3,
  Mic,
  Repeat2,
} from 'lucide-react'
import { Rating } from 'ts-fsrs'
import { accuracy, type Attempt } from '../lib/adaptiveListening'
import {
  extraSummary,
  finishExtra,
  gap,
  pool,
  replayRows,
  type Batch,
  type Drill,
  type ExtraLog,
  type ExtraMode,
} from '../lib/training'
import { onlinePractice } from '../lib/tatoeba'
import { choices, type Grade } from '../lib/fsrs'
import { GradeButtons, type Props } from './Practice'
import Recorder from './Recorder'
import AudioPlayer from './AudioPlayer'

const modes = [
  ['听写', Headphones],
  ['跟读', Mic],
  ['短语', Layers3],
] as const

function Trial({
  row,
  mode,
  props,
  onDone,
}: {
  row: Drill
  mode: ExtraMode
  props: Props
  onDone: (g: Grade, answer: string, a?: Attempt) => void
}) {
  const { item: x, level } = row
  const [answer, write] = useState(''),
    [plays, play] = useState(0),
    [peek, setPeek] = useState(false)
  const dictation = mode === '听写',
    phrase = mode === '短语'
  const [revealed, setReveal] = useState(false)
  const [recorded, record] = useState(false)
  const checked = accuracy(x.front, answer) === 1
  const replays = Math.max(0, plays - 1)
  function submit() {
    if (phrase) {
      if (checked) setReveal(true)
      else onDone(Rating.Again, answer)
      return
    }
    const a: Attempt = {
      level,
      baseLevel: props.level,
      text: x.front,
      rate: props.user.rate,
      accuracy: accuracy(x.front, answer),
      answer,
      mode: '整句',
      peeked: peek,
      replays,
    }
    onDone(checked && !peek ? Rating.Good : Rating.Again, answer, a)
  }
  return (
    <>
      {phrase ? (
        <>
          <p className="english">{gap(x)}</p>
          <p>{x.back}</p>
        </>
      ) : (
        <>
          {mode === '跟读' && (
            <div className="callout">
              <p className="english">{x.front}</p>
              <p>{x.back}</p>
            </div>
          )}
          <AudioPlayer
            text={x.front}
            audio={x.audio}
            rate={props.user.rate}
            onRate={props.changeRate}
            onPlay={() => play((n) => n + 1)}
          />
          {dictation && (
            <div className="row">
              <span className="muted">
                {level} · 重播 {replays} 次
              </span>
              <button className="link" disabled={peek} onClick={() => setPeek(true)}>
                看原文
              </button>
            </div>
          )}
          {dictation && peek && <p className="callout">{x.front}</p>}
        </>
      )}
      {mode === '跟读' ? (
        <>
          <Recorder onRecorded={() => record(true)} />
          <p className="muted">
            {recorded ? '已完成录音，评分前可下载。' : '跟读后自行评分，也可以不录音。'}
            忘记或模糊会安排复听。
          </p>
          {plays > 0 ? (
            <GradeButtons onGrade={(g) => onDone(g, recorded ? '已录音跟读' : '自主跟读')} />
          ) : (
            <p>请先播放示范句</p>
          )}
        </>
      ) : (
        <>
          <textarea
            aria-label="加练答案"
            value={answer}
            maxLength={1000}
            onChange={(e) => write(e.target.value)}
            rows={2}
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            disabled={revealed}
            placeholder={phrase ? '补全短语…' : '写下听到的句子…'}
          />
          {!revealed ? (
            <button
              className="primary"
              disabled={!answer.trim() || (dictation && !plays)}
              onClick={submit}
            >
              {dictation && !plays ? '请先播放音频' : '核对答案'}
            </button>
          ) : (
            <>
              <div className="callout">
                <b>正确 · {x.front}</b>
                <p>{x.example}</p>
              </div>
              <GradeButtons onGrade={(g) => onDone(g, answer)} />
            </>
          )}
        </>
      )}
      {row.credit && (
        <details className="solution">
          <summary>来源与授权</summary>
          <p className="muted break-all">{row.credit}</p>
        </details>
      )}
    </>
  )
}

export default function ExtraPractice(props: Props) {
  const { day, p, user, level, edit } = props
  const [mode, select] = useState<ExtraMode>(p.batch?.mode ?? '听写')
  const [last, show] = useState<ExtraLog>()
  const [busy, load] = useState(false),
    [notice, message] = useState('')
  const ctrl = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      ctrl.current?.abort()
      ctrl.current = null
    },
    [],
  )
  const b = p.batch
  const bank = pool(day, mode, level, p)
  const old = replayRows(day, p, user, Date.now())
  function start(rows: Drill[], source: string, info = '') {
    if (!rows.length) {
      message('当前没有可用材料，请尝试其他来源。')
      return
    }
    message(info)
    const batch: Batch = { mode, rows: rows.slice(0, 5), cursor: 0, source }
    edit({ batch })
  }
  async function online() {
    load(true)
    const ac = new AbortController()
    ctrl.current = ac
    const timer = window.setTimeout(() => ac.abort(), 7000)
    const query =
      day.title
        .toLowerCase()
        .match(/[a-z]{4,}/g)
        ?.at(-1) ?? day.vocab[0].word
    try {
      const rows = await onlinePractice(day.date, query, ac.signal)
      if (ac.signal.aborted) return
      if (rows.length >= 3) start(rows, 'Tatoeba')
      else if (rows.length)
        start(
          [...rows, ...bank.filter((x) => !rows.some((r) => r.item.front === x.item.front))],
          '在线与本地',
          '在线原句不足，已用本课材料补足。',
        )
      else start(bank, '本课备用', '未找到许可合适的句子，已用本课材料。')
    } catch {
      if (ctrl.current === ac) start(bank, '本课备用', '联网补充未成功，已改用本课材料。')
    } finally {
      clearTimeout(timer)
      if (ctrl.current === ac) load(false)
    }
  }
  function finish(g: Grade, answer: string, a?: Attempt) {
    const { progress, global, entry } = finishExtra(user, p, g, answer, a)
    edit(progress, global)
    show(entry)
    message('')
  }
  const log = p.extra ?? []
  return (
    <div className="narrow stack">
      <div className="row">
        <a className="link" href={'#day/' + day.date}>
          <ArrowLeft />
          {day.theme}
        </a>
        <span className="muted">{day.date}</span>
      </div>
      <div className="row">
        <h1>今日加练</h1>
        <span className="tag">已练 {extraSummary(p)}</span>
      </div>
      {notice && (
        <p role="status" className="file-feedback">
          {notice}
        </p>
      )}
      {last ? (
        <section className="panel practice">
          <h2>
            {last.attempt
              ? '正确率 ' + Math.round(last.attempt.accuracy * 100) + '%'
              : choices.find((c) => c[0] === last.grade)?.[1]}
          </h2>
          <div className="callout">
            <p className="english">{last.item.front}</p>
            <p>{last.item.back}</p>
            {last.mode === '短语' && <p className="english">{last.item.example}</p>}
          </div>
          <p>我的作答　{last.answer}</p>
          <p className="muted">
            {last.grade <= Rating.Hard ? '已加入复习。' : ''}
            {last.attempt && (last.included ? '已计入自适应听力。' : '未影响主线难度。')}
            {!b && '本组已完成。'}
          </p>
          <button className="primary" onClick={() => show(undefined)}>
            {b ? '下一题' : '再练一组'}
            <ArrowRight />
          </button>
        </section>
      ) : b ? (
        <section className="panel practice">
          <div className="row">
            <h2>
              {b.mode} · {b.source}
            </h2>
            <span>
              {b.cursor + 1} / {b.rows.length}
            </span>
          </div>
          <Trial
            key={b.cursor}
            mode={b.mode}
            row={b.rows[b.cursor]}
            props={props}
            onDone={finish}
          />
          <button
            className="link"
            onClick={() => {
              if (window.confirm('结束本组？已提交的记录会保留。')) {
                edit({ batch: undefined })
                message('')
              }
            }}
          >
            结束本组
          </button>
        </section>
      ) : (
        <section className="panel practice">
          <div className="seg">
            {modes.map(([m, Icon]) => (
              <button
                key={m}
                disabled={busy}
                className="flex items-center justify-center gap-1"
                aria-pressed={m === mode}
                onClick={() => select(m)}
              >
                <Icon size={17} />
                {m}
              </button>
            ))}
          </div>
          <h2>
            {mode === '短语' ? '语境补全' : '单句' + mode} · {bank.length}{' '}
            {mode === '短语' ? '组' : '句'}
          </h2>
          <p className="muted">
            {day.extraPool
              ? '使用本课预生成的备用材料。'
              : '旧课程未提供备用池，使用本课内容复练。'}
            提交后自动记入当天档案。
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={() => start(bank, day.extraPool ? '本课备用' : '本课复练')}
          >
            加练一组
            <ArrowRight />
          </button>
          {mode !== '短语' && (
            <>
              <button
                className="secondary"
                disabled={!old.length || busy}
                onClick={() => start(old, '错句复练')}
              >
                <Repeat2 />
                今日错听与到期句 · {old.length} 句
              </button>
              <button className="secondary" disabled={busy} onClick={online}>
                <CloudDownload />
                {busy ? '正在查找例句…' : '从 Tatoeba 补充一组'}
              </button>
              <p className="muted">联网仅查询课程主题词。无可用录音时使用系统朗读。</p>
            </>
          )}
          {mode === '听写' && (
            <a className="link" href="#settings">
              计入自动调档 · {user.includeExtras ? '已开启' : '已关闭'}
            </a>
          )}
        </section>
      )}
      {log.length > 0 && (
        <details className="solution panel">
          <summary>本课加练记录 · {log.length}</summary>
          {[...log].reverse().map((x, i) => (
            <div key={i} className="attempt">
              <b>
                {x.mode} ·{' '}
                {x.attempt
                  ? Math.round(x.attempt.accuracy * 100) + '%'
                  : choices.find((c) => c[0] === x.grade)?.[1]}{' '}
                · {x.source}
              </b>
              <p>{x.item.front}</p>
              <p className="muted">{x.answer}</p>
              {x.credit && <p className="muted break-all">{x.credit}</p>}
            </div>
          ))}
        </details>
      )}
    </div>
  )
}
