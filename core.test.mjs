import test from 'node:test'
import assert from 'node:assert/strict'
import { Rating } from 'ts-fsrs'
import { accuracy, adapt, compare, words } from '../src/lib/adaptiveListening.ts'
import { dueCards, identity, queue, rateCard } from '../src/lib/fsrs.ts'
import { blank, initial, markdown, restore, today } from '../src/lib/storage.ts'
import lesson from '../data/days/2026-12-26.json' with { type: 'json' }
import previous from '../data/days/2026-12-25.json' with { type: 'json' }

const now = Date.UTC(2026, 11, 26, 9)
const sentence = lesson.listening.find((s) => s.level === 'L2')
const mistake = {
  date: lesson.date,
  kind: '错句',
  front: sentence.text,
  back: sentence.zh,
  example: '',
  audio: sentence.audio,
}
const phrase = {
  date: previous.date,
  kind: '短语',
  front: previous.phrases[0].phrase,
  back: previous.phrases[0].meaning,
  example: previous.phrases[0].example,
  audio: null,
}
const attempt = (accuracy = 1, options = {}) => ({
  level: 'L2',
  rate: 0.85,
  replays: 0,
  peeked: false,
  accuracy,
  text: sentence.text,
  answer: sentence.text,
  mode: '整句',
  ...options,
})

test('听写忽略标点、大小写和弯撇号，逐词计算增删替换', () => {
  assert.deepEqual(words('It’s 8:30.'), ["it's", '8', '30'])
  assert.equal(accuracy("Let's go.", 'LET’S go!'), 1)
  const text = 'I set off early.'
  for (const answer of ['I set off', 'I set off late', 'I usually set off early']) {
    assert.equal(accuracy(text, answer), 0.75)
  }
  assert.equal(accuracy(text, ''), 0)
  assert.equal(accuracy('go', 'too many unrelated words'), 0)
  assert.equal(accuracy('', ''), 0)
})

test('逐词订正区分漏听、替换和多写', () => {
  const edits = compare('I set off early', 'We set early today').edits
  assert.deepEqual(edits, [
    { expected: 'i', got: 'we' },
    { expected: 'set', got: 'set' },
    { expected: 'off' },
    { expected: 'early', got: 'early' },
    { got: 'today' },
  ])
})

test('不足三次保持当前等级，错听或查看原文仍立即标记复听', () => {
  assert.equal(adapt([attempt(), attempt()]).level, 'L2')
  assert.equal(adapt([attempt(0), attempt(0)]).level, 'L2')
  assert.equal(adapt([attempt(0.99)]).recheck, true)
  assert.equal(adapt([attempt(1, { peeked: true })]).recheck, true)
  assert.equal(adapt([attempt()]).recheck, false)
})

test('只取最近三次，平均 85% 且平均重播一次可升级，超过一次则保持', () => {
  const recent = [attempt(0.8, { replays: 2 }), attempt(0.75, { replays: 1 }), attempt()]
  const next = adapt([attempt(0, { replays: 10 }), ...recent])
  assert.equal(next.level, 'L3')
  assert.equal(next.repeats, 1)
  assert.equal(adapt([...recent.slice(0, 2), attempt(1, { replays: 1 })]).level, 'L2')
  assert.equal(adapt([attempt(0.84), attempt(0.84), attempt(0.84)]).level, 'L2')
})

test('60% 不降级，低于 60% 或三次中两次查看原文会降级并复听', () => {
  assert.equal(adapt([attempt(0.6), attempt(0.6), attempt(0.6)]).level, 'L2')
  const peek = attempt(1, { peeked: true })
  for (const history of [
    [attempt(0.3), attempt(0.4), attempt()],
    [peek, peek, attempt()],
  ]) {
    const next = adapt(history)
    assert.equal(next.level, 'L1')
    assert.equal(next.recheck, true)
    assert.equal(next.up, false)
  }
  assert.equal(adapt([peek, attempt(), attempt()]).level, 'L3')
})

test('升降级不会越过 L1 和 L5', () => {
  for (const [level, score] of [
    ['L1', 0],
    ['L5', 1],
  ]) {
    assert.equal(adapt(Array(3).fill(attempt(score, { level }))).level, level)
  }
})

test('错句入队立即到期，FSRS 评分后推迟，重复错听不清空学习记录', () => {
  const deck = queue([], mistake, now)
  assert.equal(dueCards(deck, now - 1).length, 0)
  assert.equal(dueCards(deck, now).length, 1)
  const graded = rateCard(deck, mistake, Rating.Good, now)
  const scheduled = graded[0].card
  assert.equal(scheduled.reps, 1)
  assert.equal(scheduled.last_review, now)
  assert.ok(scheduled.due > now)
  assert.equal(dueCards(graded, scheduled.due - 1).length, 0)
  assert.equal(dueCards(graded, scheduled.due).length, 1)
  const reopened = queue(graded, mistake, now + 1)
  assert.equal(reopened.length, 1)
  assert.deepEqual(reopened[0].card, { ...scheduled, due: now + 1 })
})

test('跨日聚合按到期时间排序，忽略同类型词条的大小写差异', () => {
  const word = { ...phrase, kind: '单词', front: 'portion', back: '一份' }
  let deck = queue(queue(queue([], mistake, now), phrase, now - 200), word, now - 100)
  deck = queue(deck, { ...phrase, front: phrase.front.toUpperCase(), date: lesson.date }, now)
  assert.equal(deck.length, 3)
  assert.deepEqual(dueCards(deck, now).map(identity), [phrase, word, mistake].map(identity))
})

test('JSON 备份恢复两天的个人进度及已评分和待评的卡片，恢复后可继续排期', () => {
  const practice = attempt(0.75, { answer: 'I set off early.', mode: '填空' })
  const data = initial()
  data.days[previous.date] = { ...blank(), notes: '昨天的笔记' }
  data.days[lesson.date] = {
    ...blank(),
    notes: '今天的笔记',
    transcript: 'My commute',
    writing: 'A short draft',
    checks: [1],
    attempts: [practice],
    learned: [identity(phrase)],
    recorded: true,
  }
  data.history = [practice]
  data.rate = 0.85
  data.nextLevel = 'L2'
  data.reviews[lesson.date] = 1
  data.deck = queue(rateCard([], phrase, Rating.Good, now), mistake, now)
  const backup = JSON.stringify(data)
  const saved = restore(backup)
  // JSON omits last_review on ungraded cards.
  assert.deepEqual(saved, JSON.parse(backup))
  assert.equal(saved.deck[1].card.last_review, undefined)
  assert.deepEqual(dueCards(saved.deck, now).map(identity), [identity(mistake)])
  const due = saved.deck[0].card.due
  const reviewed = rateCard(saved.deck, phrase, Rating.Again, due)
  const card = reviewed.find((x) => identity(x) === identity(phrase)).card
  assert.equal(card.reps, 2)
  assert.ok(card.due > due)
})

test('拒绝损坏、版本不符、无效日期、重复卡片和越界数据', () => {
  const deck = queue([], mistake, now)
  assert.throws(() => restore('{'))
  for (const patch of [
    { version: 2 },
    { days: { '2026-02-29': blank() } },
    { nextLevel: 'L6' },
    { rate: 2 },
    { history: [attempt(1.1)] },
    { history: [attempt(1, { replays: -1 })] },
    { deck: [...deck, ...deck] },
    { deck: [{ ...deck[0], audio: 'file:///invalid' }] },
    { deck: [{ ...deck[0], card: { ...deck[0].card, due: -1 } }] },
  ]) {
    assert.throws(() => restore(JSON.stringify({ ...initial(), ...patch })))
  }
})

test('按本地日历跨年切换，Markdown 只包含指定日期的课程、作答和自检', () => {
  assert.equal(today(new Date(2026, 11, 31, 23, 59)), '2026-12-31')
  assert.equal(today(new Date(2027, 0, 1, 0, 1)), '2027-01-01')
  const days = {
    [previous.date]: { ...blank(), notes: '旧日个人笔记' },
    [lesson.date]: {
      ...blank(),
      notes: '通勤时复听',
      transcript: 'My speaking transcript.',
      writing: 'My writing draft.',
      checks: [0],
      attempts: [attempt(0.75, { answer: 'My dictation.' })],
    },
  }
  const p = days[lesson.date]
  const md = markdown(lesson, p)
  for (const text of [
    lesson.date,
    lesson.title,
    sentence.text,
    lesson.phrases[0].example,
    lesson.vocab[0].example,
    lesson.speaking.topic,
    lesson.writing.sample,
    p.notes,
    p.transcript,
    p.writing,
    p.attempts[0].answer,
    '75%',
    '- [x] ' + lesson.writing.checklist[0],
    '- [ ] ' + lesson.writing.checklist[1],
  ])
    assert.ok(md.includes(text), text)
  for (const text of [previous.date, previous.title, days[previous.date].notes]) {
    assert.ok(!md.includes(text), text)
  }
})
