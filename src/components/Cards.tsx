import { useState } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import { Rating } from 'ts-fsrs'
import { queue, rateCard } from '../lib/fsrs'
import type { Day, Phrase } from '../lib/types'
import { accuracy } from '../lib/adaptiveListening'
import { contains, focused, material, gap, occurs, phraseChoices, quizItems } from '../lib/training'
import { GradeButtons, StudyCards, type Props } from './Practice'
import AudioPlayer from './AudioPlayer'

function Enrichment({ x }: { x: Phrase }) {
  return (
    <div className="pointers">
      {x.upgrade && (
        <div>
          <b>表达升级</b>
          <span>
            {x.upgrade.basic} → {x.upgrade.advanced}
          </span>
        </div>
      )}
      <div>
        <b>搭配提醒</b>
        <span>{x.tip}</span>
      </div>
      {x.soundTip && (
        <div>
          <b>连读弱读</b>
          <span>{x.soundTip}</span>
        </div>
      )}
    </div>
  )
}

function WarmCard({
  day,
  x,
  mode,
  rate,
  onRate,
  onGrade,
  marked,
}: {
  day: Day
  x: Phrase
  mode: number
  rate: number
  onRate: (r: number) => void
  onGrade: Props['grade']
  marked: boolean
}) {
  const [answer, setAnswer] = useState(''),
    [listened, played] = useState(false)
  const matches = occurs(day, x.phrase)
  const s = day.listening.find((s) => s.audio && contains(s.text, x.phrase))
  const [choices] = useState(() =>
    phraseChoices(day, x, mode === 1 ? s?.text || x.phrase : undefined),
  )
  const [graded, setGraded] = useState(false)
  const item = material(day.date, x)
  const open = mode === 0 || !!answer
  return (
    <>
      {mode === 0 ? (
        <h2 className="term">{x.phrase}</h2>
      ) : (
        <h3>{mode === 1 ? (s ? '听例句，选出其中的搭配' : '听发音，选择对应短语') : x.meaning}</h3>
      )}
      {mode !== 2 && (
        <AudioPlayer
          text={s?.text || x.phrase}
          audio={s?.audio}
          rate={rate}
          onRate={onRate}
          onPlay={() => played(true)}
        />
      )}
      {mode === 0 && s && <p className="muted">音频来自今日精听，留意句中的词块。</p>}
      {mode !== 0 && (
        <div className="options">
          {choices.map((t) => (
            <button
              key={t.phrase}
              className={answer && t === x ? 'right' : answer === t.phrase ? 'wrong' : ''}
              disabled={!!answer || (mode === 1 && !listened)}
              onClick={() => {
                setAnswer(t.phrase)
                if (t !== x) {
                  onGrade(item, Rating.Again)
                  setGraded(true)
                }
              }}
            >
              {t.phrase}
            </button>
          ))}
        </div>
      )}
      {open && (
        <>
          {mode !== 0 && (
            <b role="status">
              {answer === x.phrase ? '选对了' : '正确搭配是 ' + x.phrase + '，已加入复习'}
            </b>
          )}
          <div className="callout">
            <h3>{x.meaning}</h3>
            <p className="english">{x.example}</p>
            {x.exampleZh && <p className="muted">{x.exampleZh}</p>}
            {!!matches.length && (
              <div className="tags">
                <span>已在今日{matches.join('、')}中出现</span>
              </div>
            )}
          </div>
          <Enrichment x={x} />
          {graded ? (
            <p className="file-feedback">已记录，按 FSRS 安排复习。</p>
          ) : (
            <>
              <p className="muted">
                {marked ? '已学过本词块，可重新评分' : '凭熟悉程度评分，记入预热和复习计划'}
              </p>
              <GradeButtons
                onGrade={(g) => {
                  onGrade(item, g)
                  setGraded(true)
                }}
              />
            </>
          )}
        </>
      )}
    </>
  )
}

export function Warmup(props: Props & { vocab: boolean }) {
  const { day, p, user, grade, changeRate, vocab } = props
  const cards = focused(day)
  const warmed = p.warmed ?? p.learned
  const [at, set] = useState(() =>
    Math.max(
      0,
      cards.findIndex((t) => !warmed.includes(t.phrase)),
    ),
  )
  const [mode, setMode] = useState(vocab ? 3 : 0)
  const x = cards[at]
  const n = cards.filter((t) => warmed.includes(t.phrase)).length
  return (
    <>
      <div className="seg" aria-label="预热方式" role="group">
        {['认读', '听音辨词', '中译英', '核心词'].map((label, i) => (
          <button key={label} onClick={() => setMode(i)} aria-pressed={mode === i}>
            {label}
          </button>
        ))}
      </div>
      {mode === 3 ? (
        <StudyCards {...props} />
      ) : (
        <section className="panel practice">
          <div className="row">
            <span className="tag">
              {x.kind}
              {day.writing.targets.some((t) => t === x.phrase) ? ' · 写作目标' : ''}
            </span>
            <span className="muted">
              已热身 {n} / {cards.length} 组
            </span>
          </div>
          <p className="muted">
            {n < 3 ? '先熟悉 3 组常用表达，随时可切到精听。' : '预热已完成，可继续练习其余搭配。'}
          </p>
          <WarmCard
            key={mode + '-' + at}
            day={day}
            x={x}
            mode={mode}
            rate={user.rate}
            onRate={changeRate}
            onGrade={grade}
            marked={warmed.includes(x.phrase)}
          />
          <div className="row">
            <button className="link" disabled={!at} onClick={() => set(at - 1)}>
              <ChevronLeft />
              上一组
            </button>
            <span>
              {at + 1} / {cards.length}
            </span>
            <button className="link" onClick={() => set((at + 1) % cards.length)}>
              {at + 1 === cards.length ? '回到首组' : '下一组'}
              <ChevronRight />
            </button>
          </div>
        </section>
      )}
    </>
  )
}

export function Quiz({ day, p, edit, user }: Props) {
  const cards = quizItems(day)
  const [answer, write] = useState('')
  const [index, setIndex] = useState(p.quiz?.length ?? 0)
  const [result, show] = useState<boolean>()
  const x = cards[index]
  const done = p.quiz ?? []
  if (!x)
    return (
      <section className="panel practice">
        <h2>
          本轮答对 {done.filter((q) => q.correct).length} / {done.length}
        </h2>
        {done.map((q) => (
          <div key={q.term}>
            <b>
              {q.correct ? '✓' : '待复习'}　{q.term}
            </b>
            {!q.correct && <p>我的答案　{q.answer}</p>}
          </div>
        ))}
        <button
          className="secondary"
          onClick={() => {
            setIndex(0)
            show(undefined)
            write('')
          }}
        >
          <RotateCcw />
          再测一次
        </button>
      </section>
    )
  return (
    <section className="panel practice">
      <div className="row">
        <span className="tag">{x.kind}填空</span>
        <span>
          {index + 1} / {cards.length}
        </span>
      </div>
      <p className="english">{gap(x)}</p>
      <p className="muted">{x.back}</p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (result !== undefined || !answer.trim()) return
          const correct = accuracy(x.front, answer) === 1
          const quiz = [...done.slice(0, index), { term: x.front, answer, correct }]
          edit(
            { quiz },
            { deck: correct ? rateCard(user.deck, x, Rating.Good) : queue(user.deck, x) },
          )
          show(correct)
        }}
      >
        <input
          type="text"
          value={answer}
          onChange={(e) => write(e.target.value)}
          disabled={result !== undefined}
          aria-label="闭卷答案"
          placeholder="凭记忆填入英文…"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
        />
        {result === undefined ? (
          <button className="primary" disabled={!answer.trim()}>
            提交答案
          </button>
        ) : (
          <>
            <p role="status" className="callout">
              <b>
                {result ? '回答正确' : '已加入到期复习'} · {x.front}
              </b>
              {x.example}
            </p>
            <button
              type="button"
              className="primary"
              onClick={() => {
                show(undefined)
                write('')
                setIndex(index + 1)
              }}
            >
              {index + 1 === cards.length ? '查看成绩' : '下一题'}
              <ArrowRight />
            </button>
          </>
        )}
      </form>
    </section>
  )
}
