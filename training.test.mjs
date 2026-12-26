import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Rating } from 'ts-fsrs'
import { blank, initial, restore, key } from '../src/lib/storage.ts'
import { dueCards, queue, rateCard } from '../src/lib/fsrs.ts'
import { notebook, markdown, sourceDates } from '../src/lib/exports.ts'
import {
  contains,
  extraSummary,
  finishExtra,
  focused,
  gap,
  mainStatus,
  material,
  occurs,
  phraseChoices,
  pool,
  quizItems,
  replayRows,
} from '../src/lib/training.ts'
import { licensedRows } from '../src/lib/tatoeba.ts'
import { cacheDates } from '../scripts/offline.mjs'
import day from '../data/days/2026-12-26.json' with { type: 'json' }
import entries from '../data/manifest.json' with { type: 'json' }
const now = Date.UTC(2026, 11, 26, 8),
  date = day.date
const drill = (mode) => ({
  ...blank(),
  batch: { mode, source: '本课备用', cursor: 0, rows: pool(day, mode, 'L2', blank()) },
})
const attempt = {
  level: 'L2',
  accuracy: 0,
  replays: 1,
  peeked: true,
  rate: 0.85,
  text: drill('听写').batch.rows[0].item.front,
  answer: 'I missed it.',
  mode: '整句',
}
const wrap = (u) => restore(JSON.stringify(u))

test('一条录音命中两个短语时，不把另一个正确短语当成干扰项', () => {
  const text = day.listening.find((x) => x.level === 'L2').text
  const target = day.phrases.find((x) => x.phrase === 'avoid rush hour')
  const choices = phraseChoices(day, target, text)
  assert.equal(choices.length, 4)
  assert.deepEqual(
    choices.filter((x) => contains(text, x.phrase)),
    [target],
  )
})

test('不同难度的加练按主线档位调一级，未满三次保持，恢复后可解释', () => {
  const u = { ...initial(), includeExtras: true, nextLevel: 'L4' }
  const p = drill('听写')
  const easy = { ...attempt, level: 'L1' }
  const first = finishExtra(u, p, Rating.Again, easy.answer, easy, now)
  assert.equal(first.global.nextLevel, 'L4')
  const recent = { ...u, history: [attempt, attempt] }
  const result = finishExtra(recent, p, Rating.Again, easy.answer, easy, now)
  const saved = wrap({ ...recent, ...result.global })
  assert.equal(saved.nextLevel, 'L3')
  assert.equal(saved.history.at(-1).level, 'L1')
  assert.equal(saved.history.at(-1).baseLevel, 'L4')
})

test('保留 P1 版本、旧课程、笔记和已评分卡片，旧包无加练池时回退主课', () => {
  assert.equal(key, 'dayling.p0.v1')
  const old = structuredClone(day)
  delete old.extraPool
  for (const x of old.phrases) {
    delete x.upgrade
    delete x.soundTip
    delete x.exampleZh
  }
  for (const x of old.vocab) {
    delete x.family
    delete x.contrast
  }
  const p = {
    ...blank(),
    notes: '保留这个词',
    learned: [...old.phrases.map((x) => x.phrase), ...old.vocab.map((x) => x.word)],
  }
  const u = {
    ...initial(),
    history: [attempt],
    days: { [date]: p },
    deck: rateCard([], material(date, old.phrases[0]), Rating.Good, now),
  }
  assert.deepEqual(wrap(u), u)
  assert.ok(mainStatus(p, old)[0])
  assert.ok(mainStatus(p, old)[4])
  assert.equal(pool(old, '听写', 'L2', p).length, 5)
  assert.equal(pool(old, '短语', 'L2', p).length, 5)
  assert.doesNotMatch(markdown(old, p), /undefined|null/)
  assert.equal(quizItems(old).length, 5)
})

test('预热优先排序，闭卷含目标词块，语境按整词遮挡', () => {
  assert.deepEqual(
    new Set(
      focused(day)
        .slice(0, 3)
        .map((x) => x.phrase),
    ),
    new Set(day.writing.targets),
  )
  const items = quizItems(day)
  assert.equal(items.length, 5)
  assert.ok(day.writing.targets.every((t) => items.some((x) => x.front === t)))
  for (const x of items) assert.ok(!contains(gap(x), x.front))
  assert.equal(gap({ front: 'set', example: 'Set the offset.' }), '_______ the offset.')
  assert.ok(!contains('making room for', 'make room for'))
  const p = {
    ...blank(),
    warmed: day.writing.targets,
    quiz: items,
    recorded: true,
    attempts: [attempt],
    writing: 'draft',
    checks: [0, 1, 2, 3],
  }
  assert.deepEqual(mainStatus(p, day), [true, true, true, true, true])
})

test('听错即入 FSRS，加练默认独立，开关只改变之后的三次窗口', () => {
  const u = { ...initial(), history: [attempt, attempt], nextLevel: 'L2' }
  const p = drill('听写')
  const wrong = finishExtra(u, p, Rating.Again, attempt.answer, attempt, now)
  assert.equal(wrong.progress.attempts.length, 0)
  assert.equal(wrong.progress.batch.cursor, 1)
  assert.equal(wrong.global.history.length, 2)
  assert.equal(wrong.global.nextLevel, 'L2')
  assert.equal(dueCards(wrong.global.deck, now).length, 1)
  assert.equal(wrong.entry.included, false)
  const enabled = finishExtra(
    { ...u, includeExtras: true },
    p,
    Rating.Again,
    attempt.answer,
    attempt,
    now,
  )
  assert.equal(enabled.global.nextLevel, 'L1')
  assert.equal(enabled.global.history.length, 3)
  assert.equal(enabled.entry.included, true)
  assert.equal(u.history.length, 2)
  const success = { ...attempt, peeked: false, accuracy: 1, answer: attempt.text }
  const improved = finishExtra(
    { ...u, history: [success, success], includeExtras: true },
    p,
    Rating.Good,
    attempt.text,
    success,
    now,
  )
  assert.equal(improved.global.nextLevel, 'L3')
})

test('未完成加练可随 JSON 恢复，短语和跟读进入复习且不计入听写', () => {
  let p = drill('短语'),
    u = { ...initial(), includeExtras: true }
  const original = JSON.stringify(day)
  for (let i = 0; i < 5; i++) {
    const { progress, global } = finishExtra(
      u,
      p,
      i === 0 ? Rating.Hard : Rating.Again,
      'try',
      undefined,
      now,
    )
    u = wrap({ ...u, ...global, days: { [date]: progress } })
    p = u.days[date]
    assert.equal(p.extra.length, i + 1)
    assert.equal(p.batch?.cursor, i < 4 ? i + 1 : undefined)
  }
  assert.equal(extraSummary(p), '5 组短语')
  assert.equal(u.deck.length, 5)
  assert.equal(dueCards(u.deck, now).length, 4)
  const next = finishExtra(
    u,
    { ...p, batch: drill('跟读').batch },
    Rating.Hard,
    '自主跟读',
    undefined,
    now,
  )
  assert.equal(next.global.deck.length, 6)
  assert.equal(extraSummary(next.progress), '1 句 · 5 组短语')
  assert.equal(next.global.history.length, 0)
  assert.equal(JSON.stringify(day), original)
})

test('错句合并日期内与跨日到期卡，去重，正确复练会重新排期', () => {
  const prior = { ...drill('听写').batch.rows[1].item, date: '2026-12-24' }
  const u = { ...initial(), deck: queue([], prior, now) }
  const p = { ...blank(), attempts: [attempt, attempt] }
  const rows = replayRows(day, p, u, now)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].item.date, prior.date)
  assert.equal(rows[1].item.front, attempt.text)
  const next = finishExtra(
    u,
    { ...p, batch: { mode: '跟读', source: '复练', rows, cursor: 0 } },
    Rating.Good,
    '自主跟读',
    undefined,
    now,
  )
  assert.ok(next.global.deck[0].card.due > now)
})

test('只有加练的日期也在全部已学中，断网缺课时保留文本、答案和署名', () => {
  const p = drill('听写')
  p.batch.rows[0].credit = 'Tatoeba · Example owner · CC0 1.0'
  const { progress, global } = finishExtra(initial(), p, Rating.Again, attempt.answer, attempt, now)
  const u = wrap({ ...initial(), ...global, days: { [date]: progress, '2026-12-25': blank() } })
  assert.deepEqual(sourceDates('all', entries, u, date), [date])
  for (const text of [
    markdown(day, progress),
    notebook([{ date, progress }]),
    notebook([{ date, lesson: day, progress }], 'md'),
  ]) {
    for (const expected of [
      '今日加练记录',
      attempt.text,
      attempt.answer,
      'Tatoeba · Example owner',
      '待复习',
    ])
      assert.ok(text.includes(expected))
    assert.doesNotMatch(text, /undefined/)
  }
  assert.ok(!markdown(day, blank()).includes(attempt.answer))
})

test('恢复时拒绝错误的开关、越界进度、损坏作答和外部跟踪音频', () => {
  const p = drill('听写'),
    b = p.batch
  for (const item of [
    { batch: { ...b, cursor: 5 } },
    { quiz: [{}] },
    { extra: [{}] },
    { warmed: [false] },
    {
      batch: {
        ...b,
        rows: [{ ...b.rows[0], item: { ...b.rows[0].item, audio: 'https://example.org/x.mp3' } }],
      },
    },
  ]) {
    assert.throws(() => wrap({ ...initial(), days: { [date]: { ...p, ...item } } }))
  }
  assert.throws(() => wrap({ ...initial(), includeExtras: 'false' }))
})

test('Tatoeba 只保留有署名的许可原句和直接翻译，唯一可用录音走静态 MP3', () => {
  const base = {
    id: 42,
    text: 'The train was late this morning.',
    owner: 'Writer',
    lang: 'eng',
    is_unapproved: false,
    license: 'CC BY 2.0 FR',
  }
  const audio = {
    author: 'Speaker',
    license: 'CC BY 4.0',
    attribution_url: 'https://example.org/credit',
  }
  const row = {
    ...base,
    audios: [audio],
    translations: [{ ...base, id: 45, text: '今天早上火车晚点了。', lang: 'cmn', is_direct: true }],
  }
  const rows = licensedRows(
    [row, row, { ...row, id: 43, text: 'Where can I buy a ticket?', audios: [] }],
    date,
  )
  assert.equal(rows.length, 2)
  assert.equal(rows[0].item.audio, 'https://audio.tatoeba.org/sentences/eng/42.mp3')
  assert.equal(rows[1].item.audio, null)
  assert.match(rows[0].credit, /Speaker/)
  for (const patch of [
    { is_unapproved: true },
    { owner: '' },
    { translations: [] },
    { audios: [audio, audio] },
    { audios: [{ ...audio, license: 'unknown' }] },
    { license: 'unknown' },
  ])
    assert.equal(licensedRows([{ ...row, ...patch }], date).length, 0)
})

test('预置未来一周时，五天离线窗口覆盖今天和明天', () => {
  const dates = cacheDates(entries, new Date(now))
  assert.equal(dates.size, 5)
  assert.ok(dates.has(date) && dates.has('2026-12-27') && !dates.has('2027-01-02'))
  assert.equal(cacheDates(entries.slice(0, 2), new Date(now)).size, 2)
})

test('七个新示例大类互异，核心词不重样，目标词块跨听说写直接复现', () => {
  const fresh = entries
    .filter((e) => e.date > date && e.date <= '2027-01-02')
    .map((e) => JSON.parse(readFileSync('data/days/' + e.date + '.json', 'utf8')))
  assert.equal(new Set(fresh.map((d) => d.category)).size, 7)
  assert.equal(new Set(fresh.flatMap((d) => d.vocab.map((x) => x.word))).size, 84)
  for (const d of fresh) {
    assert.equal(quizItems(d).length, 5)
    for (const t of d.writing.targets) assert.deepEqual(occurs(d, t), ['听力', '口语', '写作'], t)
    assert.ok(d.vocab.every((x) => x.family.length >= 2 && x.family.length <= 3 && x.contrast))
    assert.ok(
      [...d.phrases, ...d.extraPool.phrases].every((x) => x.upgrade?.basic && x.tip && x.soundTip),
    )
    for (const mode of ['听写', '跟读', '短语']) {
      const rows = pool(d, mode, 'L1', blank())
      assert.equal(rows.length, mode === '短语' ? 5 : 3)
      assert.ok(rows.every((x) => x.item.date === d.date))
    }
  }
})
