import { Rating } from 'ts-fsrs'
import { adapt, words, type Attempt } from './adaptiveListening.ts'
import { levels, type Day, type Level, type Phrase, type Vocab } from './types.ts'
import { dueCards, identity, queue, rateCard, type Material, type Grade } from './fsrs.ts'
import type { Progress, UserData } from './storage.ts'

export type ExtraMode = '听写' | '跟读' | '短语'
export type Drill = { item: Material; level: Level; credit?: string }
export type Batch = { mode: ExtraMode; source: string; rows: Drill[]; cursor: number }
export type ExtraLog = Drill & {
  mode: ExtraMode
  source: string
  grade: Grade
  answer: string
  attempt?: Attempt
  included: boolean
}
export type QuizAnswer = { term: string; answer: string; correct: boolean }
export type PracticeProgress = {
  warmed?: string[]
  quiz?: QuizAnswer[]
  extra?: ExtraLog[]
  batch?: Batch
}

const isText = (x: unknown) => typeof x === 'string'
function validDrill(d: Drill) {
  const m = d?.item
  return (
    !!m &&
    [m.front, m.back, m.example].every(isText) &&
    typeof m.date === 'string' &&
    /^\d{4}-\d\d-\d\d$/.test(m.date) &&
    ['短语', '错句'].includes(m.kind) &&
    (m.audio === null ||
      (isText(m.audio) &&
        /^(?:https:\/\/audio\.tatoeba\.org\/sentences\/eng\/\d+\.mp3|(?:\.\/)?data\/days\/\d{4}-\d\d-\d\d\/audio\/[\w.-]+\.mp3)$/.test(
          m.audio,
        ))) &&
    levels.includes(d.level) &&
    (d.credit === undefined || isText(d.credit))
  )
}
export function validPractice(p: PracticeProgress, check: (a: Attempt) => boolean) {
  const b = p.batch
  const mode = (m: ExtraMode) => ['听写', '跟读', '短语'].includes(m)
  return (
    (p.warmed === undefined || (Array.isArray(p.warmed) && p.warmed.every(isText))) &&
    (p.quiz === undefined ||
      (Array.isArray(p.quiz) &&
        p.quiz.every(
          (x) => x && isText(x.term) && isText(x.answer) && typeof x.correct === 'boolean',
        ))) &&
    (p.extra === undefined ||
      (Array.isArray(p.extra) &&
        p.extra.every(
          (x) =>
            validDrill(x) &&
            mode(x.mode) &&
            isText(x.source) &&
            typeof x.included === 'boolean' &&
            isText(x.answer) &&
            [1, 2, 3, 4].includes(x.grade) &&
            (x.attempt === undefined || check(x.attempt)),
        ))) &&
    (b === undefined ||
      (!!b &&
        mode(b.mode) &&
        isText(b.source) &&
        Array.isArray(b.rows) &&
        b.rows.every(validDrill) &&
        b.rows.length <= 5 &&
        Number.isInteger(b.cursor) &&
        b.cursor >= 0 &&
        b.cursor < b.rows.length))
  )
}

export function contains(text: string, phrase: string) {
  return (' ' + words(text).join(' ') + ' ').includes(' ' + words(phrase).join(' ') + ' ')
}
export function occurs(d: Day, term: string) {
  return [
    d.listening.some((s) => contains(s.text, term)) ? '听力' : '',
    contains(d.speaking.sample, term) ? '口语' : '',
    contains(d.writing.sample, term) ? '写作' : '',
  ].filter(Boolean)
}
// A recording can contain two target phrases. Neither is a valid distractor.
export function phraseChoices(day: Day, target: Phrase, recording?: string) {
  function shuffle<T>(values: T[]) {
    for (let i = values.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[values[i], values[j]] = [values[j], values[i]]
    }
    return values
  }
  const distractors = day.phrases.filter(
    (t) =>
      t.phrase !== target.phrase &&
      (recording ? !contains(recording, t.phrase) : t.meaning !== target.meaning),
  )
  return shuffle([target, ...shuffle(distractors).slice(0, 3)])
}
export function focused(d: Day) {
  return [...d.phrases].sort((a, b) => score(b) - score(a))
  function score(t: Phrase) {
    return (d.writing.targets.some((x) => x === t.phrase) ? 5 : 0) + occurs(d, t.phrase).length
  }
}

export function material(date: string, x: Phrase | Vocab): Material {
  return {
    date,
    kind: 'phrase' in x ? '短语' : '单词',
    front: 'phrase' in x ? x.phrase : x.word,
    back: x.meaning,
    example: x.example,
    audio: null,
  }
}
export function gap(item: Material) {
  const literal = item.front.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return item.example.replace(new RegExp('\\b' + literal + '\\b', 'gi'), '_______')
}
export function quizItems(d: Day) {
  const cards = [...focused(d), ...d.vocab].map((x) => material(d.date, x))
  const targets = cards.filter((x) => d.writing.targets.some((term) => term === x.front))
  const rest = cards.filter((x) => !targets.includes(x)).reverse()
  return [...targets, ...rest].filter((x) => gap(x) !== x.example).slice(0, 5)
}

export function mainStatus(p: Progress, day?: Day) {
  const legacyPhrases = p.learned.filter((x) => x.includes(' ')).length
  const legacyWords = p.learned.length - legacyPhrases
  return [
    (p.warmed?.length ?? legacyPhrases) >= Math.min(3, day?.phrases.length ?? 3),
    p.attempts.length > 0,
    p.recorded || !!p.transcript.trim(),
    !!p.writing.trim() && p.checks.length >= (day?.writing.checklist.length ?? 4),
    p.quiz !== undefined
      ? p.quiz.length >= (day ? quizItems(day).length : 5)
      : p.warmed === undefined && legacyWords >= 3,
  ]
}
export function extraSummary(p?: Progress) {
  const rows = p?.extra ?? []
  const phrases = rows.filter((x) => x.mode === '短语').length
  return [
    rows.length > phrases || !phrases ? rows.length - phrases + ' 句' : '',
    phrases ? phrases + ' 组短语' : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

function unique(rows: Drill[]) {
  const seen = new Set<string>()
  return rows.filter(({ item }) => {
    const id = identity(item)
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}
export function pool(d: Day, mode: ExtraMode, level: Level, p: Progress) {
  const { date } = d
  const rows: Drill[] =
    mode === '短语'
      ? (d.extraPool?.phrases ?? d.phrases).map((x) => ({ level, item: material(date, x) }))
      : (d.extraPool?.listening ?? d.listening).map((s) => ({
          level: s.level,
          item: {
            date,
            kind: '错句',
            front: s.text,
            back: s.zh,
            example: s.keywords.join(' / '),
            audio: s.audio,
          },
        }))
  const done = p.extra?.filter((x) => x.mode === mode).length ?? 0
  const sorted = unique(rows).sort(
    (a, b) =>
      Math.abs(levels.indexOf(level) - levels.indexOf(a.level)) -
      Math.abs(levels.indexOf(level) - levels.indexOf(b.level)),
  )
  if (!sorted.length) return []
  const start = (done + Math.floor(done / sorted.length)) % sorted.length
  return [...sorted.slice(start), ...sorted.slice(0, start)].slice(0, 5)
}
export function replayRows(d: Day, p: Progress, user: UserData, now: number) {
  const attempts = [
    ...p.attempts,
    ...(p.extra ?? []).flatMap((x) => (x.attempt ? [x.attempt] : [])),
  ].reverse()
  const wrong: Drill[] = []
  for (const a of attempts) {
    if (a.accuracy === 1 && !a.peeked) continue
    const saved = p.extra?.find((x) => x.item.front === a.text)
    const sentence = [...d.listening, ...(d.extraPool?.listening ?? [])].find(
      (s) => s.text === a.text,
    )
    const item = saved?.item ??
      user.deck.find((x) => x.kind === '错句' && x.front === a.text) ?? {
        date: d.date,
        kind: '错句' as const,
        front: a.text,
        back: sentence?.zh || '',
        example: sentence?.keywords.join(' / ') || '',
        audio: sentence?.audio ?? null,
      }
    wrong.push({ level: a.level, item, credit: saved?.credit })
  }
  const due = dueCards(user.deck, now)
    .filter((x) => x.kind === '错句')
    .map(({ card, ...item }) => {
      const source = user.days[item.date]
      const past = source?.extra?.find((r) => r.item.front === item.front)
      return {
        item,
        level:
          past?.level ??
          source?.attempts.find((a) => a.text === item.front)?.level ??
          d.recommendedLevel,
        credit: past?.credit,
      }
    })
  // Keep room for today's mistakes even with a large historical backlog.
  return unique([...due.slice(0, 3), ...wrong, ...due.slice(3)]).slice(0, 5)
}

export function finishExtra(
  user: UserData,
  p: Progress,
  grade: Grade,
  answer: string,
  attempt?: Attempt,
  now = Date.now(),
) {
  const b = p.batch!
  const row = b.rows[b.cursor],
    item = row.item
  const included = !!(attempt && user.includeExtras)
  const entry: ExtraLog = {
    ...row,
    mode: b.mode,
    source: b.source,
    grade,
    answer,
    attempt,
    included,
  }
  // Extra sentences may be much easier or harder than the main lesson.
  // Use their real scores, but move at most one step from the active course level.
  const history = included
    ? [
        ...user.history,
        { ...attempt!, baseLevel: user.nextLevel ?? attempt!.baseLevel ?? attempt!.level },
      ].slice(-3)
    : user.history
  const decision = included ? adapt(history) : null
  const due = user.deck.some((x) => identity(x) === identity(item) && x.card.due <= now)
  let deck = user.deck
  if (
    grade === Rating.Again ||
    (attempt && (attempt.accuracy < 1 || attempt.peeked)) ||
    decision?.recheck
  ) {
    deck = queue(deck, item, now)
  } else if (
    grade === Rating.Hard ||
    due ||
    (b.mode === '短语' && !deck.some((x) => identity(x) === identity(item)))
  ) {
    deck = rateCard(deck, item, grade, now)
  }
  const progress: Progress = {
    ...p,
    extra: [...(p.extra ?? []), entry],
    batch: b.cursor + 1 < b.rows.length ? { ...b, cursor: b.cursor + 1 } : undefined,
  }
  const global = { history, deck, nextLevel: decision?.level ?? user.nextLevel }
  return { progress, global, entry }
}
