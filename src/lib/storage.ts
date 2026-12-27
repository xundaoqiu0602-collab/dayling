import { levels, rates, type Level } from './types.ts'
import { identity, type Review } from './fsrs.ts'
import type { Attempt } from './adaptiveListening.ts'
import { validPractice, type PracticeProgress } from './training.ts'

export const key = 'dayling.p0.v1'
export type Progress = PracticeProgress & {
  notes: string
  transcript: string
  writing: string
  checks: number[]
  learned: string[]
  recorded: boolean
  attempts: Attempt[]
}
export type UserData = {
  includeExtras?: boolean
  version: 1
  days: Record<string, Progress>
  deck: Review[]
  history: Attempt[]
  nextLevel: Level | null
  rate: number
  reviews: Record<string, number>
}
export const blank = (): Progress => ({
  notes: '',
  transcript: '',
  writing: '',
  checks: [],
  learned: [],
  recorded: false,
  attempts: [],
})
export const initial = (): UserData => ({
  version: 1,
  days: {},
  deck: [],
  history: [],
  nextLevel: null,
  rate: 1,
  reviews: {},
})
export const today = (d = new Date()) =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
export const asDate = (date: string) => new Date(date + 'T12:00:00')
export const formatDate = (d: string) =>
  asDate(d).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })

const validDate = (d: string) => /^\d{4}-\d\d-\d\d$/.test(d) && today(asDate(d)) === d
const str = (s: unknown) => typeof s === 'string'
const count = (x: number) => Number.isSafeInteger(x) && x >= 0
const object = (obj: unknown) => !!obj && typeof obj === 'object' && !Array.isArray(obj)
const speed = (r: number) => rates.some((x) => x === r)
function attempt(a: Attempt) {
  return (
    object(a) &&
    levels.includes(a.level) &&
    (a.baseLevel === undefined || levels.includes(a.baseLevel)) &&
    Number.isFinite(a.accuracy) &&
    a.accuracy >= 0 &&
    a.accuracy <= 1 &&
    count(a.replays) &&
    typeof a.peeked === 'boolean' &&
    speed(a.rate) &&
    str(a.text) &&
    str(a.answer) &&
    ['整句', '填空'].includes(a.mode)
  )
}
function progress(p: Progress) {
  return (
    object(p) &&
    str(p.notes) &&
    str(p.transcript) &&
    str(p.writing) &&
    typeof p.recorded === 'boolean' &&
    Array.isArray(p.learned) &&
    p.learned.every(str) &&
    Array.isArray(p.checks) &&
    p.checks.every(count) &&
    Array.isArray(p.attempts) &&
    p.attempts.every(attempt) &&
    validPractice(p, attempt)
  )
}
function review(r: Review) {
  const c = r.card
  return (
    validDate(r.date) &&
    ['短语', '单词', '错句'].includes(r.kind) &&
    [r.front, r.back, r.example].every(str) &&
    (r.audio === null ||
      (str(r.audio) &&
        /^(?:https:\/\/audio\.tatoeba\.org\/sentences\/\w+\/\d+\.mp3|(?:\.\/)?data\/days\/\d{4}-\d\d-\d\d\/audio\/[\w.-]+)$/.test(
          r.audio,
        ))) &&
    object(c) &&
    count(c.due) &&
    c.due < 8.64e15 &&
    (c.last_review === undefined
      ? c.reps === 0
      : count(c.last_review) && c.last_review < 8.64e15) &&
    [0, 1, 2, 3].includes(c.state) &&
    [c.learning_steps, c.reps, c.lapses].every(count) &&
    [c.stability, c.difficulty, c.elapsed_days, c.scheduled_days].every(
      (x) => Number.isFinite(x) && x >= 0,
    )
  )
}
export function restore(json: string): UserData {
  const s = JSON.parse(json) as UserData
  if (
    !object(s) ||
    s.version !== 1 ||
    (s.includeExtras !== undefined && typeof s.includeExtras !== 'boolean') ||
    !object(s.days) ||
    !Object.entries(s.days).every(([d, p]) => validDate(d) && progress(p)) ||
    !Array.isArray(s.deck) ||
    !s.deck.every(review) ||
    new Set(s.deck.map(identity)).size !== s.deck.length ||
    !object(s.reviews) ||
    !Object.entries(s.reviews).every(([d, n]) => validDate(d) && count(n)) ||
    !Array.isArray(s.history) ||
    !s.history.every(attempt) ||
    !speed(s.rate) ||
    !(s.nextLevel === null || levels.includes(s.nextLevel))
  )
    throw Error('备份内容或版本不正确')
  return s
}

export function download(filename: string, content: string, type = 'text/markdown') {
  const url = URL.createObjectURL(new Blob([content], { type: type + ';charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

export { markdown } from './exports.ts'
